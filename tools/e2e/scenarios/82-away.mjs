// SPDX-License-Identifier: AGPL-3.0-only
// Away in a call (ADR 0134): B chooses "after 5 minutes"; with B's clock
// moved on, B's microphone goes off, the panel says why and A sees a moon
// next to B. B turns the microphone on from the note; the moon goes.
// B is on a page of its own here: a moved clock stays for the whole context.
import { signedInPage } from "../lib/browser.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "away",
  async run(t) {
    const { A } = t;
    // Not on the usual page meanwhile: B would be in two places.
    await t.B.goto("about:blank");
    const errors = [];
    const B = await signedInPage(A.context().browser(), { ...t.b }, errors);
    const bName = t.b.user.display_name;
    await B.clock.install();
    await B.evaluate(() => {
      const key = "nosilence.voice-settings";
      const s = JSON.parse(localStorage.getItem(key) ?? "{}");
      localStorage.setItem(key, JSON.stringify({ ...s, awayAfter: 5 }));
    });
    await joinVoice(t, A);
    await joinVoice(t, B);
    const moon = A.locator(".side-list")
      .locator("li", { hasText: bName })
      .getByRole("img", { name: "Away: microphone off" });

    // No sign of B for over five minutes.
    await B.mouse.move(5, 5);
    // The time jumps on, but only 16 s of timers run (one away check): a
    // fast-forward of five minutes fired the call's own timers too, and its
    // connection could time out.
    const now = await B.evaluate(() => Date.now());
    await B.clock.setSystemTime(now + 5 * 60_000 + 20_000);
    await B.clock.runFor(16_000);
    const note = B.getByRole("status").filter({
      hasText: "went off after 5 minutes away",
    });
    await note.waitFor({ timeout: 10_000 });
    await moon.waitFor({ timeout: 10_000 });
    // The note is the panel's first row, above "Voice connected".
    const bPanel = B.getByRole("region", { name: "Voice call" });
    const noteBox = await note.boundingBox();
    const infoBox = await bPanel
      .getByRole("button", { name: /Open the room$/ })
      .boundingBox();
    t.expect(
      noteBox.y + noteBox.height <= infoBox.y + 1,
      `the away note is above "Voice connected" (${Math.round(noteBox.y + noteBox.height)} / ${Math.round(infoBox.y)})`,
    );
    await bPanel.screenshot({ path: `${t.results}/away-panel.png` });

    await note.getByRole("button", { name: "Turn it on" }).click();
    await note.waitFor({ state: "detached" });
    await moon.waitFor({ state: "detached", timeout: 10_000 });
    t.expect(
      (await A.locator(".side-list")
        .locator("li", { hasText: bName })
        .getByRole("img")
        .count()) === 0,
      "no mute icon next to B any more",
    );
    // In the room, a click pins the connection bubble; pressing another
    // button (Together) closes it at once.
    const aPanel = A.getByRole("region", { name: "Voice call" });
    const aInfo = aPanel.getByRole("button", { name: /Open the room$/ });
    // The first click takes A to the room, the second pins the bubble.
    await aInfo.click();
    await A.waitForURL(/\/c\/[^/]+\/[^/]+$/);
    await aInfo.click();
    const bubble = A.locator("#call-bubble");
    await bubble.waitFor();
    await A.mouse.move(600, 400);
    t.expect(await bubble.isVisible(), "a click keeps the bubble open");
    await aPanel
      .getByRole("button", { name: "Together: a video or the whiteboard" })
      .click();
    await bubble.waitFor({ state: "detached", timeout: 1_000 });
    await A.keyboard.press("Escape");
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
    await B.context().close();
    t.expect(errors.length === 0, `no page errors for B: ${errors.join(" | ")}`);
  },
};
