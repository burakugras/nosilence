// SPDX-License-Identifier: AGPL-3.0-only
// Away in a call (ADR 0134): B chooses "after 5 minutes"; with B's clock
// moved on, B's microphone goes off, the panel says why and A sees a moon
// next to B. B turns the microphone on from the note; the moon goes.
// B's clock stays installed for the page: keep this scenario the last one.
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "away",
  async run(t) {
    const { A, B } = t;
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
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
    await B.evaluate(() => {
      const key = "nosilence.voice-settings";
      const s = JSON.parse(localStorage.getItem(key) ?? "{}");
      delete s.awayAfter;
      localStorage.setItem(key, JSON.stringify(s));
    });
  },
};
