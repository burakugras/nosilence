// SPDX-License-Identifier: AGPL-3.0-only
// Screen sharing (ADR 0026): LIVE for the others, watching, who watches,
// quality changed live, the stream's sound (ADR 0126), stopping.
import { joinVoice, showLarge } from "../lib/voice.mjs";

const playing = (page) =>
  page
    .locator(".stream-view video")
    .evaluate((v) => v.videoWidth > 0 && !v.paused && v.readyState >= 2);

/** The other person's stream sound as LiveKit has it on `page`. */
const streamSound = (page) =>
  page.evaluate(() => {
    for (const p of window.__nosilenceRoom?.remoteParticipants.values() ?? [])
      for (const pub of p.audioTrackPublications.values())
        if (pub.source === "screen_share_audio")
          return {
            subscribed: pub.isSubscribed,
            volume: pub.track
              ? Math.round(pub.track.getVolume() * 100) / 100
              : null,
          };
    return null;
  });

export default {
  name: "screen share",
  async run(t) {
    const { A, B } = t;
    const name = t.a.user.display_name;
    await joinVoice(t, A);
    await joinVoice(t, B);

    await A.getByRole("button", { name: "Share your screen" }).click();
    const live = A.getByRole("button", { name: /^Your stream, / });
    await live.waitFor({ timeout: 15_000 });

    // B watches; the picture plays.
    const watch = B.getByRole("button", { name: `Watch ${name}'s stream` });
    await watch.waitFor({ timeout: 15_000 });
    await watch.click();
    await B.getByRole("region", { name: `${name}'s screen` }).waitFor();
    await t.until(() => playing(B), "the stream plays for B", 15_000);

    // Watched from another page it is small (ADR 0163); its volume is on the
    // call's own page.
    await showLarge(B);
    await t.until(() => playing(B), "the stream plays large for B", 15_000);

    // The stream's sound (ADR 0126): B receives it while watching, at B's
    // own stream volume; it can be turned off and on.
    const soundOff = B.getByRole("button", {
      name: "Turn off the stream's sound",
    });
    await soundOff.waitFor({ timeout: 10_000 });
    await t.until(
      async () => (await streamSound(B))?.subscribed === true,
      "B receives the stream's sound",
      10_000,
    );
    await B.getByRole("slider", { name: "Stream volume" }).fill("40");
    await t.until(
      async () => (await streamSound(B))?.volume === 0.4,
      "the stream plays at 40 %",
      5000,
    );
    await soundOff.click();
    const soundOn = B.getByRole("button", {
      name: "Turn on the stream's sound",
    });
    await soundOn.waitFor();
    t.expect(
      (await B.getByRole("slider", { name: "Stream volume" }).inputValue()) ===
        "0",
      "the volume shows 0 while the sound is off",
    );
    await soundOn.click();
    await soundOff.waitFor();
    await B.getByRole("slider", { name: "Stream volume" }).fill("100");

    // Not watching: the sound is not received at all; watching again, it is.
    await B.getByRole("region", { name: `${name}'s screen` })
      .getByRole("button", { name: "Stop watching" })
      .click();
    await t.until(
      async () => (await streamSound(B))?.subscribed === false,
      "B no longer receives the sound after stopping watching",
      10_000,
    );
    await watch.click();
    await t.until(
      async () => (await streamSound(B))?.subscribed === true,
      "B receives the sound again when watching again",
      10_000,
    );

    // A's LIVE menu shows B watching; the quality changes without stopping.
    await live.click();
    const menu = A.getByRole("dialog", { name: "Your stream" });
    await menu
      .getByText(`Watching: ${t.b.user.display_name}`)
      .waitFor({ timeout: 10_000 });
    await menu.getByRole("radio", { name: /1080p, sharp text/ }).click();
    await t.until(
      async () =>
        (await A.getByRole("button", {
          name: /^Your stream, 1080p, sharp text/,
        }).count()) === 1,
      "the stream is now 1080p, sharp text",
      5000,
    );
    await B.waitForTimeout(1500);
    t.expect(
      await playing(B),
      "B still sees the stream after the quality change",
    );

    // A stops: B's view closes.
    if (!(await menu.isVisible())) await live.click();
    await menu.getByRole("button", { name: "Stop sharing" }).click();
    await B.getByRole("region", { name: `${name}'s screen` }).waitFor({
      state: "detached",
      timeout: 10_000,
    });
    await A.getByRole("button", { name: "Share your screen" }).waitFor();
  },
};
