// SPDX-License-Identifier: AGPL-3.0-only
// Clips (ADR 0138): A and B in a call for a few seconds; A saves the last
// 30 seconds: a WAV file of what A heard and said, a few seconds long and
// not silent. B is told that A saved a clip, once, also when the first notice
// is lost (ADR 0170).
import { readFileSync } from "node:fs";
import { freshCommunity } from "../lib/api.mjs";
import { deaf, joinVoice, lost } from "../lib/voice.mjs";

export default {
  name: "clips",
  async run(t) {
    const { A, B } = t;
    const aName = t.a.user.display_name;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E clip ${Date.now().toString(36)}`,
    );
    await joinVoice(t, A, c);
    await joinVoice(t, B, c);
    const button = A.getByRole("button", { name: /^Save the last 30 seconds/ });
    await t.until(
      async () => await button.isEnabled(),
      "the clip button is ready",
      10_000,
    );
    await A.waitForTimeout(4_000);

    await deaf(B, true);
    const [download] = await Promise.all([
      A.waitForEvent("download"),
      button.click(),
    ]);
    t.expect(
      /^Clip \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.wav$/.test(
        download.suggestedFilename(),
      ),
      `the clip's name (${download.suggestedFilename()})`,
    );
    const wav = readFileSync(await download.path());
    const rate = wav.readUInt32LE(24);
    const samples = (wav.length - 44) / 2;
    const seconds = samples / rate;
    let sum = 0;
    for (let i = 44; i < wav.length; i += 2)
      sum += (wav.readInt16LE(i) / 32768) ** 2;
    const rms = Math.sqrt(sum / samples);
    t.log(`clip: ${seconds.toFixed(1)} s at ${rate} Hz, RMS ${rms.toFixed(4)}`);
    t.expect(
      wav.subarray(0, 4).toString() === "RIFF" && rate === 24_000,
      "a 24 kHz WAV",
    );
    t.expect(seconds >= 3 && seconds <= 30.5, "a few seconds, at most 30");
    t.expect(rms > 0.001, "the call's sound is in it");
    await A.getByText(/^Saved the last \d+ seconds as a file/).waitFor({
      timeout: 5_000,
    });

    await t.until(async () => (await lost(B)) > 0, "the notice is lost for B");
    const told = B.getByText(`${aName} saved the last 30 seconds of the call`);
    t.expect((await told.count()) === 0, "B knows nothing yet");
    await deaf(B, false);
    await told.waitFor({ timeout: 10_000 });
    await B.waitForTimeout(2_500);
    t.expect((await told.count()) === 1, "B is told once");
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
  },
};
