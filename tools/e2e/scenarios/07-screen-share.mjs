// SPDX-License-Identifier: AGPL-3.0-only
// Screen sharing (ADR 0026): LIVE for the others, watching, who watches,
// quality changed live, stopping.
import { joinVoice } from "../lib/voice.mjs";

const playing = (page) =>
  page
    .locator(".stream-view video")
    .evaluate((v) => v.videoWidth > 0 && !v.paused && v.readyState >= 2);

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
