// SPDX-License-Identifier: AGPL-3.0-only
// Voice messages (ADR 0046): A records (the fake microphone speaks), stops,
// listens and sends; B sees the player with a waveform of the speech, plays
// it and changes the speed. Escape cancels a recording. In a direct
// conversation too.
import { APP } from "../lib/api.mjs";

const messages = (page) => page.getByRole("list", { name: "Messages" }).first();

/** Records about `ms` and sends it from the open composer. */
async function record(page, ms) {
  await page.getByRole("button", { name: "Record a voice message" }).click();
  await page
    .getByRole("timer", { name: "Recording time" })
    .waitFor({ timeout: 10_000 });
  await page.waitForTimeout(ms);
  await page.getByRole("button", { name: "Stop recording" }).click();
  await page
    .getByRole("group", { name: "Your recording" })
    .waitFor({ timeout: 10_000 });
}

export default {
  name: "voice messages",
  async run(t) {
    const { A, B } = t;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    const before = await messages(B).locator(".voice-player").count();

    // Escape cancels: the composer is back, nothing sent.
    await A.getByRole("button", { name: "Record a voice message" }).click();
    await A.getByRole("timer", { name: "Recording time" }).waitFor({
      timeout: 10_000,
    });
    await A.keyboard.press("Escape");
    await A.getByRole("textbox", { name: /^Message / }).waitFor();
    t.expect(true, "Escape cancels a recording");

    // Record, listen, send.
    await record(A, 3000);
    await A.screenshot({ path: `${t.results}/voice-A-preview.png` });
    await A.getByRole("button", { name: "Send" }).click();
    await A.getByRole("textbox", { name: /^Message / }).waitFor();

    // B gets it: a player with a waveform that follows the speech.
    const player = messages(B).locator(".voice-player").nth(before);
    await player.waitFor({ timeout: 15_000 });
    const heights = await player
      .locator(".voice-bars span")
      .evaluateAll((bars) => bars.map((b) => b.style.height));
    t.expect(heights.length === 48, `48 bars (${heights.length})`);
    t.expect(
      new Set(heights).size > 5,
      "the waveform follows the speech, not flat",
    );
    const time = await player.locator(".voice-time").textContent();
    t.expect(/^0:0[2-4]$/.test(time), `it lasts about 3 seconds (${time})`);

    await player.getByRole("button", { name: "Play" }).click();
    await t.until(
      () =>
        player
          .locator("audio")
          .evaluate((a) => !a.paused && a.currentTime > 0.3),
      "B hears it play",
      10_000,
    );
    await player.getByRole("button", { name: "Speed 1×" }).click();
    t.expect(
      (await player.locator("audio").evaluate((a) => a.playbackRate)) === 1.5,
      "the speed changes while it plays",
    );
    await B.screenshot({ path: `${t.results}/voice-B-player.png` });
    await player.getByRole("button", { name: "Pause" }).click();

    // A click on the waveform moves there.
    const bars = player.getByRole("slider", { name: "Position" });
    const box = await bars.boundingBox();
    await B.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
    await t.until(
      async () => {
        const at = await player.locator("audio").evaluate((a) => a.currentTime);
        return at > 1.5 && at < 3.5;
      },
      "a click on the waveform moves in the recording",
      5000,
    );

    // A direct conversation too.
    await A.goto(`${APP}/messages/${t.dm}`);
    await B.goto(`${APP}/messages/${t.dm}`);
    const dmBefore = await messages(B).locator(".voice-player").count();
    await record(A, 1500);
    await A.getByRole("button", { name: "Send" }).click();
    await messages(B)
      .locator(".voice-player")
      .nth(dmBefore)
      .waitFor({ timeout: 15_000 });
    t.expect(true, "voice messages work in a direct conversation");
  },
};
