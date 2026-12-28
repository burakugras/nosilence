// SPDX-License-Identifier: AGPL-3.0-only
// A lost message of the whiteboard (ADR 0169). When someone joins or leaves a
// call its key changes, and a device a little behind cannot open what comes
// with the new one: the message is gone. Here A opens none for a while, as B
// opens the board and draws; and again as B ends it. A gets both all the same.
import { joinVoice } from "../lib/voice.mjs";

/** While `on`, this page opens no data message of the call, as with a missing key. */
const deaf = (page, on) =>
  page.evaluate((on) => {
    const manager = window.__nosilenceRoom.engine.e2eeManager;
    window.__e2eOpenData ??= manager.handleEncryptedData.bind(manager);
    window.__e2eLost = 0;
    manager.handleEncryptedData = on
      ? () => {
          window.__e2eLost++;
          return Promise.reject(new Error("no key"));
        }
      : window.__e2eOpenData;
  }, on);
const lost = (page) => page.evaluate(() => window.__e2eLost);

export default {
  name: "lost board",
  async run(t) {
    const { A, B } = t;
    await joinVoice(t, A);
    await joinVoice(t, B);

    await deaf(A, true);
    await B.getByRole("button", {
      name: "Together: a video or the whiteboard",
    }).click();
    await B.getByRole("dialog", { name: "Together: a video or the whiteboard" })
      .getByRole("button", { name: /^Whiteboard/ })
      .click();
    await B.locator(".board-tools").waitFor();
    const paper = await B.locator(".board-canvas").boundingBox();
    await B.mouse.move(paper.x + 40, paper.y + 40);
    await B.mouse.down();
    await B.mouse.move(paper.x + 300, paper.y + 200, { steps: 8 });
    await B.mouse.up();
    await t.until(
      async () => (await lost(A)) >= 2,
      "the opening and the line are lost for A",
    );
    const board = A.getByRole("region", { name: "Whiteboard" });
    t.expect((await board.count()) === 0, "A has no board");

    await deaf(A, false);
    await board.waitFor({ timeout: 10_000 });
    t.expect(true, "the board reaches A a moment later");
    // The line too: some of A's canvas is painted.
    await t.until(
      () =>
        A.locator(".board-canvas").evaluate((canvas) => {
          const { data } = canvas
            .getContext("2d")
            .getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
          return false;
        }),
      "with the line drawn before",
      10_000,
    );

    // The end is lost as well: B says it again when A shows the old board.
    await deaf(A, true);
    await B.getByRole("button", {
      name: "End the whiteboard for everyone",
    }).click();
    await B.getByRole("button", { name: "End it", exact: true }).click();
    await B.locator(".board-canvas").waitFor({ state: "detached" });
    await t.until(async () => (await lost(A)) > 0, "the end is lost for A");
    t.expect((await board.count()) === 1, "A still has the board");
    await deaf(A, false);
    await board.waitFor({ state: "detached", timeout: 10_000 });
    t.expect(true, "the end reaches A a moment later");
  },
};
