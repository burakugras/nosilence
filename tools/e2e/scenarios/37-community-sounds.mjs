// SPDX-License-Identifier: AGPL-3.0-only
// A community's own sound effects (ADR 0052, part 2): the owner adds a sound
// in the community settings (a stereo WAV that starts with a second of
// silence and runs 7 s: the app keeps 5 s from the first sound); in a call
// it shows under "This community" in the grid, and B sees its emoji on A's
// card when A plays it.
import { settled } from "../lib/ui.mjs";
import { APP, call } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

/** 44.1 kHz stereo 16-bit WAV: `silence` s, then a 440 Hz tone for `tone` s. */
function wav(silence = 1, tone = 7) {
  const rate = 44_100;
  const frames = rate * (silence + tone);
  const data = Buffer.alloc(frames * 4);
  for (let i = rate * silence; i < frames; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000);
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const cards = (page) => page.getByRole("list", { name: "In the call" });

export default {
  name: "community sounds",
  async run(t) {
    const { A, B } = t;
    const c = t.community;
    await A.goto(APP + t.channelUrl());

    // A (owner) adds a sound; the name comes from the file.
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings.getByRole("button", { name: "Sounds", exact: true }).click();
    await settings.getByLabel(/^Sound \(/).setInputFiles({
      name: "victory horn.wav",
      mimeType: "audio/wav",
      buffer: wav(),
    });
    t.expect(
      (await settings.getByLabel("Name", { exact: true }).inputValue()) ===
        "victory horn",
      "the name comes from the file",
    );
    await settings.getByLabel("Emoji", { exact: true }).fill("🎺");
    await settings.getByRole("button", { name: "Add sound" }).click();
    const row = settings
      .getByRole("list", { name: "Community sounds" })
      .getByRole("listitem")
      .filter({ hasText: "victory horn" });
    await row.waitFor({ timeout: 15_000 });
    t.expect(
      (await row.textContent()).includes("5.0 s"),
      "the silence at the start is cut and 5 s are kept",
    );
    await A.screenshot({ path: `${t.results}/community-sounds-settings.png` });
    await A.keyboard.press("Escape");

    try {
      // In a call: under "This community"; B sees it played.
      await joinVoice(t, A);
      await joinVoice(t, B);
      await cards(B).getByText("E2E A").waitFor({ timeout: 15_000 });
      await A.getByRole("button", { name: "Sound effects" }).click();
      const own = A.getByRole("group", { name: "This community's sounds" });
      await own.getByRole("button", { name: /victory horn/ }).click();
      await cards(B)
        .getByRole("img", { name: "E2E A played 🎺" })
        .waitFor({ timeout: 10_000 });
      t.expect(true, "B sees the community sound on A's card");
      await settled(A);
      await A.screenshot({ path: `${t.results}/community-sounds-grid.png` });
      await A.keyboard.press("Escape");
    } finally {
      const { sounds } = await call(`/api/communities/${c.id}/sounds`, {
        cookie: t.a.cookie,
      });
      for (const s of sounds)
        await call(`/api/communities/${c.id}/sounds/${s.id}`, {
          method: "DELETE",
          cookie: t.a.cookie,
        });
      for (const p of [A, B])
        await p
          .getByRole("button", { name: "Leave call" })
          .click({ timeout: 2000 })
          .catch(() => {});
    }
  },
};
