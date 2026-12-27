// SPDX-License-Identifier: AGPL-3.0-only
// The call's screens keep their room (ADR 0155): the voice panel's buttons
// stay inside it, live too; the room's header is one line in a narrow
// window; with the whiteboard on the stage the people go to one row of small
// cards and the chat's message box stays on the page.
import { joinVoice } from "../lib/voice.mjs";

const look = (page) =>
  page.evaluate(() => {
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const media = document.querySelector(".voice-panel-media");
    const main = box(".text-channel");
    return {
      past: [...(media?.querySelectorAll("button") ?? [])]
        .filter(
          (b) =>
            b.getBoundingClientRect().right >
            media.parentElement.getBoundingClientRect().right,
        )
        .map((b) => b.getAttribute("aria-label")),
      head: Math.round(box(".room-scene-head")?.height ?? 0),
      cards: Math.round(box(".voice-cards.room")?.height ?? 0),
      stage: Math.round(box(".stream-slot:not(:empty)")?.height ?? 0),
      chat: Math.round(box(".messages, .messages-start-only")?.height ?? 0),
      // How far the message box (with its hint) ends past the page.
      over: Math.round(
        Math.max(
          ...[
            ...document.querySelectorAll(".composer-area, .composer-hint"),
          ].map((e) => e.getBoundingClientRect().bottom),
        ) - main.bottom,
      ),
    };
  });

export default {
  name: "call stage",
  async run(t) {
    const { A, B } = t;
    const sizes = [
      [1280, 800],
      [720, 640],
      [420, 520],
    ];
    const each = async (what, check) => {
      for (const [width, height] of sizes) {
        await A.setViewportSize({ width, height });
        await A.waitForTimeout(300);
        const seen = await look(A);
        t.log(`${what} ${width}: ${JSON.stringify(seen)}`);
        if (process.env.TOUR_DIR)
          await A.screenshot({
            path: `${process.env.TOUR_DIR}/${what}-${width}.png`,
          });
        check(seen, `${what} at ${width}x${height}`, width);
      }
      await A.setViewportSize({ width: 1280, height: 800 });
    };

    await A.setViewportSize({ width: 1280, height: 800 });
    await joinVoice(t, A);
    await joinVoice(t, B);
    await A.locator(".side-list")
      .getByRole("link", { name: / chat/ })
      .first()
      .click();
    await A.getByRole("region", { name: /^Room: / }).waitFor();

    await each("room", (seen, at) => {
      t.expect(seen.head <= 40, `the room's header is one line, ${at}`);
      t.expect(seen.past.length === 0, `buttons in the panel, ${at}`);
    });

    await A.getByRole("button", { name: "Share your screen" }).first().click();
    await A.getByRole("button", { name: /^Your stream, / }).waitFor({
      timeout: 15_000,
    });
    await A.getByRole("button", {
      name: "Together: a video or the whiteboard",
    }).click();
    await A.getByRole("dialog", { name: "Together: a video or the whiteboard" })
      .getByRole("button", { name: /^Whiteboard/ })
      .click();
    await A.getByRole("region", { name: "Whiteboard" }).waitFor();

    await each("board", (seen, at, width) => {
      t.expect(seen.past.length === 0, `live, buttons in the panel, ${at}`);
      t.expect(seen.cards <= 56, `the people take one small row, ${at}`);
      t.expect(seen.over <= 0, `the message box is on the page, ${at}`);
      t.expect(seen.stage >= 150, `the board keeps its room, ${at}`);
      if (width === 1280) t.expect(seen.chat >= 60, `the chat shows, ${at}`);
    });
  },
};
