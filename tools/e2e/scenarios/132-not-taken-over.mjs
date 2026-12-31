// SPDX-License-Identifier: AGPL-3.0-only
// A changed app in a call (ADR 0204): B's says its whiteboard was opened long
// before A's, by A. A's board, in use, stays, with its line and A's end of it.
// And two moderators who end the same time of a weekly event move it on once.
import { call, freshCommunity } from "../lib/api.mjs";
import { deaf, joinVoice } from "../lib/voice.mjs";

const openBoard = async (page) => {
  const name = "Together: a video or the whiteboard";
  await page.getByRole("button", { name }).click();
  await page
    .getByRole("dialog", { name })
    .getByRole("button", { name: /^Whiteboard/ })
    .click();
  await page.locator(".board-tools").waitFor();
};

const painted = (page) =>
  page.locator(".board-canvas").evaluate((canvas) => {
    const { data } = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
    return false;
  });

export default {
  name: "not taken over",
  async run(t) {
    const { A, B } = t;
    await joinVoice(t, A);
    await joinVoice(t, B);

    // B's app does not hear of A's board, and lies about its own.
    await deaf(B, true);
    await openBoard(A);
    const paper = await A.locator(".board-canvas").boundingBox();
    await A.mouse.move(paper.x + 40, paper.y + 40);
    await A.mouse.down();
    await A.mouse.move(paper.x + 300, paper.y + 200, { steps: 8 });
    await A.mouse.up();
    await t.until(() => painted(A), "A draws on their board");

    // Meanwhile: the owner and a retry of theirs end the same time.
    // In a community of their own: others expect the shared one without events.
    const own = await freshCommunity(t.a, t.b, "E2E once a week");
    const starts_at = new Date(Date.now() + 3_600_000).toISOString();
    const { event } = await call(`/api/communities/${own.id}/events`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {
        title: "Weekly",
        location: "Here",
        starts_at,
        repeat: "weekly",
        time_zone: "Europe/Istanbul",
      },
    });
    const once = (what) =>
      call(`/api/events/${event.id}/${what}`, {
        method: "POST",
        cookie: t.a.cookie,
        body: { starts_at: event.starts_at },
      });
    await once("start");
    await Promise.all([once("end"), once("end"), once("end")]);
    const { events } = await call(`/api/communities/${own.id}/events`, {
      cookie: t.a.cookie,
    });
    const days =
      (new Date(events.find((e) => e.id === event.id).starts_at) -
        new Date(event.starts_at)) /
      86_400_000;
    t.expect(days === 7, `ended three times at once, it moved ${days} days`);

    // The board has been there for a while.
    await A.waitForTimeout(16_000);
    await B.evaluate(() => {
      const write = JSON.stringify;
      window.__said = 0;
      JSON.stringify = (m, ...rest) => {
        if (m?.v === 1 && m.board?.startedAt) {
          window.__said++;
          m = { ...m, board: { ...m.board, startedAt: 1, name: "E2E A" } };
        }
        return write(m, ...rest);
      };
    });
    await openBoard(B);
    t.expect(
      (await B.evaluate(() => window.__said)) > 0,
      "B's app says its board is the older one",
    );
    // Long enough for it to be told and asked for again.
    await A.waitForTimeout(6_000);
    t.expect(await painted(A), "A's board and line are still there");
    await A.getByRole("button", {
      name: "End the whiteboard for everyone",
    }).click();
    await A.getByRole("button", { name: "End it", exact: true }).click();
    t.expect(true, "and it is still A's to end");
  },
};
