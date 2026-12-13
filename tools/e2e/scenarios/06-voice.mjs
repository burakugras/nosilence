// SPDX-License-Identifier: AGPL-3.0-only
// An end-to-end encrypted call: both connect, each hears the other, Mute
// silences, and one person's volume and "Mute for me" apply (ADR 0007, 0024).
import { heard, joinVoice, volumeOf } from "../lib/voice.mjs";

export default {
  name: "voice",
  async run(t) {
    const { A, B } = t;
    await joinVoice(t, A);
    await joinVoice(t, B);
    // The channel one is in looks "connected", not selected like the open
    // text channel: only the text channel is the current page.
    const side = A.locator(".side-list");
    const joined = side.getByRole("button", { name: /, connected\. Open the room$/ });
    await joined.waitFor({ timeout: 10_000 });
    t.expect(
      (await joined.getAttribute("aria-current")) === null &&
        (await joined.textContent()).includes("Connected") &&
        (await side.locator("[aria-current='page']").count()) === 1,
      "the voice channel shows Connected; only the text channel is selected",
    );
    t.expect(
      await A.evaluate(() => window.__nosilenceRoom?.isE2EEEnabled),
      "the call is end-to-end encrypted",
    );
    const loud = await t.until(
      async () => {
        const e = await heard(B);
        return e > 0.02 && e;
      },
      "B hears A (decrypted speech)",
      15_000,
    );
    await t.until(async () => (await heard(A)) > 0.02, "A hears B", 15_000);

    // A mutes: B hears (almost) nothing; unmuted again, B hears A.
    await A.getByRole("button", { name: "Mute", exact: true }).click();
    await t.until(
      async () => (await heard(B)) < loud / 20,
      "Mute silences A for B",
      8000,
    );
    await A.getByRole("button", { name: "Mute", exact: true }).click();
    await t.until(
      async () => (await heard(B)) > loud / 4,
      "B hears A again after unmuting",
      8000,
    );

    // B sets A to 200 %, then mutes A only for B.
    await B.getByRole("list", { name: "In the call" })
      .getByRole("button", { name: new RegExp(t.a.user.display_name) })
      .first()
      .click();
    const card = B.getByRole("dialog", {
      name: `${t.a.user.display_name}'s volume`,
    });
    const slider = card.getByRole("slider");
    await slider.focus();
    for (let i = 0; i < 20; i++) await slider.press("ArrowRight");
    await card.getByText("200%").waitFor();
    await t.until(
      async () => (await volumeOf(B)) === 2,
      "A plays at 200 % for B",
      5000,
    );
    await card.getByRole("checkbox", { name: "Mute for me" }).check();
    // Muted for me: B stops receiving A at all.
    await t.until(
      async () => (await heard(B)) < loud / 20,
      "A is silent for B only",
      5000,
    );
    t.expect((await heard(A)) > 0.02, "B is still heard by A");
    await card.getByRole("checkbox", { name: "Mute for me" }).uncheck();
    await t.until(
      async () => (await heard(B)) > loud / 4,
      "B hears A again",
      8000,
    );
    await card.getByRole("button", { name: "Reset to 100%" }).click();
    await t.until(
      async () => (await volumeOf(B)) === 1,
      "A is back at 100 % for B",
      5000,
    );
    await B.keyboard.press("Escape");
  },
};
