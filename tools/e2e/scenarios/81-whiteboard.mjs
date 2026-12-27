// SPDX-License-Identifier: AGPL-3.0-only
// The call's whiteboard (ADR 0133): A opens it from the panel's menu and
// draws; B sees the line with A's name at the pen; B erases it, and A's
// board empties too. B draws, Ctrl+Z takes it back. A draws again; B leaves
// and comes back and gets the board from A. B, a member who did not open
// it, cannot clear or end it (ADR 0135); A, its opener and the owner, saves
// it as a picture and sends it to the call's chat, then ends it.
import { readFileSync } from "node:fs";
import { freshCommunity } from "../lib/api.mjs";
import { joinVoice, showLarge } from "../lib/voice.mjs";

/** How many pixels of the board are drawn on (not the paper). */
const inked = (page) =>
  page.locator(".board-canvas").evaluate((c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });

/** Drags across the board, from and to fractions of its size. */
async function drag(page, [x1, y1], [x2, y2]) {
  const box = await page.locator(".board-canvas").boundingBox();
  await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    const f = i / 12;
    await page.mouse.move(
      box.x + box.width * (x1 + (x2 - x1) * f),
      box.y + box.height * (y1 + (y2 - y1) * f),
    );
  }
  await page.mouse.up();
}

export default {
  name: "whiteboard",
  async run(t) {
    const { A, B } = t;
    const aName = t.a.user.display_name;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E board ${Date.now().toString(36)}`,
    );
    await joinVoice(t, A, c);
    await joinVoice(t, B, c);

    await A.getByRole("button", {
      name: "Together: a video or the whiteboard",
    }).click();
    await A.getByRole("dialog", { name: "Together: a video or the whiteboard" })
      .getByRole("button", { name: /^Whiteboard/ })
      .click();
    const boardA = A.getByRole("region", { name: "Whiteboard" });
    const boardB = B.getByRole("region", { name: "Whiteboard" });
    await boardA.waitFor({ timeout: 10_000 });
    await boardB.waitFor({ timeout: 10_000 });
    await boardB.getByText(`Opened by ${aName}`).waitFor();
    await showLarge(B);

    // A draws in blue; B sees it, with A's name at the pen.
    await boardA.getByRole("radio", { name: "Blue" }).click();
    await drag(A, [0.2, 0.3], [0.6, 0.5]);
    await t.until(async () => (await inked(B)) > 200, "B sees A's line");
    await boardB
      .locator(".board-tag", { hasText: aName })
      .waitFor({ timeout: 5_000 });

    // B erases it: gone on both.
    await boardB.getByRole("button", { name: "Eraser" }).click();
    await drag(B, [0.2, 0.3], [0.6, 0.5]);
    await t.until(async () => (await inked(B)) === 0, "B's board is empty");
    await t.until(async () => (await inked(A)) === 0, "A's board is empty too");

    // B draws and takes it back.
    await boardB.getByRole("button", { name: "Pen" }).click();
    await drag(B, [0.1, 0.8], [0.9, 0.8]);
    await t.until(async () => (await inked(A)) > 200, "A sees B's line");
    await B.keyboard.press("Control+z");
    await t.until(
      async () => (await inked(A)) === 0,
      "undo takes it away for A",
    );

    // A draws; B comes back to the call and gets the board.
    await drag(A, [0.3, 0.2], [0.3, 0.8]);
    await t.until(async () => (await inked(B)) > 200, "B sees the new line");
    await B.getByRole("button", { name: "Leave call" }).click();
    await joinVoice(t, B, c);
    await boardB.waitFor({ timeout: 10_000 });
    await showLarge(B);
    await t.until(
      async () => (await inked(B)) > 200,
      "B gets the board on joining",
    );

    // B is a member and did not open it: no clearing it or ending it.
    t.expect(
      (await boardB
        .getByRole("button", { name: "End the whiteboard for everyone" })
        .count()) === 0 &&
        (await boardB
          .getByRole("button", { name: "Clear the board" })
          .count()) === 0,
      "B cannot clear or end A's board",
    );
    t.expect(
      (await boardA
        .getByRole("button", { name: "Clear the board" })
        .count()) === 1,
      "A, who opened it, can",
    );

    // A saves it as a picture: a PNG named for the day.
    const [download] = await Promise.all([
      A.waitForEvent("download"),
      boardA.getByRole("button", { name: "Save as a picture" }).click(),
    ]);
    t.expect(
      /^Whiteboard \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.png$/.test(
        download.suggestedFilename(),
      ),
      `the picture's name (${download.suggestedFilename()})`,
    );
    const png = readFileSync(await download.path());
    t.expect(
      png.subarray(1, 4).toString() === "PNG" && png.readUInt32BE(16) === 1920,
      "the picture is a 1920 wide PNG",
    );

    // A sends it to the call's chat; B finds it there.
    await boardA
      .getByRole("button", { name: "Send the picture to the chat" })
      .click();
    await A.getByText("The whiteboard was sent to the chat").waitFor({
      timeout: 15_000,
    });
    await B.getByRole("navigation", { name: `${c.name} channels` })
      .getByRole("link", { name: /^General chat/ })
      .click();
    await B.getByRole("list", { name: "Messages" })
      .locator("li img")
      .first()
      .waitFor({ timeout: 15_000 });

    // A ends it for everyone.
    await boardA
      .getByRole("button", { name: "End the whiteboard for everyone" })
      .click();
    await A.getByRole("button", { name: "End it", exact: true }).click();
    await boardB.waitFor({ state: "detached", timeout: 10_000 });
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
  },
};
