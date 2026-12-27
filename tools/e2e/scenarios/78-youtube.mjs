// SPDX-License-Identifier: AGPL-3.0-only
// A YouTube video played together (ADR 0128), with a fake player at
// YouTube's address: a wrong link is refused; A plays a link with a start
// time; B is asked first (nothing loads from YouTube before), then follows
// A's pause, seek and play at B's own volume; the title reaches B; A stops
// it; "do not ask again" opens the next one at once.
import { joinVoice, showLarge } from "../lib/voice.mjs";
import { fakeYouTube, playerFrame, playerState } from "../lib/fakeYouTube.mjs";

export default {
  name: "youtube",
  async run(t) {
    const { A, B } = t;
    const aName = t.a.user.display_name;
    await fakeYouTube(A);
    const bYouTube = await fakeYouTube(B);
    for (const p of [A, B])
      await p
        .evaluate(() => localStorage.removeItem("nosilence.youtube-allowed"))
        .catch(() => {});
    await joinVoice(t, A);
    await joinVoice(t, B);

    // A pastes a link; a wrong one is refused first.
    const start = async (link) => {
      await A.getByRole("button", {
        name: "Together: a video or the whiteboard",
      }).click();
      const menu = A.getByRole("dialog", {
        name: "Together: a video or the whiteboard",
      });
      await menu.getByRole("textbox", { name: /YouTube link/ }).fill(link);
      await menu.getByRole("button", { name: "Play" }).click();
      return menu;
    };
    const menu = await start("https://vimeo.com/123");
    await menu
      .getByRole("alert")
      .getByText("That is not a YouTube video link.")
      .waitFor();
    await menu
      .getByRole("textbox", { name: /YouTube link/ })
      .fill("https://youtu.be/dQw4w9WgXcQ?t=30");
    await menu.getByRole("button", { name: "Play" }).click();
    await menu.waitFor({ state: "detached" });

    // A is asked too, then the player starts at 0:30 with YouTube's controls.
    const viewA = A.getByRole("region", { name: /^Video together: / });
    await viewA
      .getByText("You play a YouTube video for the call.")
      .waitFor({ timeout: 10_000 });
    await viewA.getByRole("button", { name: "Open YouTube" }).click();
    await t.until(
      async () => {
        const s = await playerState(A).catch(() => null);
        return s?.state === 1 && s.at >= 30 && s.controls === "1";
      },
      "A's player plays from 0:30",
      10_000,
    );

    // B is asked first: nothing has been loaded from YouTube yet.
    const viewB = B.getByRole("region", { name: /^Video together: / });
    await viewB
      .getByText(`${aName} plays a YouTube video.`)
      .waitFor({ timeout: 10_000 });
    t.expect(
      bYouTube.requests === 0 &&
        (await B.locator("iframe.watch-youtube").count()) === 0,
      "nothing loads from YouTube for B before B opens it",
    );
    await viewB
      .getByRole("checkbox", { name: "Do not ask again on this device" })
      .check();
    await viewB.getByRole("button", { name: "Open YouTube" }).click();

    // B follows A, without controls, and sees the title.
    await t.until(
      async () => {
        const [a, b] = [
          await playerState(A),
          await playerState(B).catch(() => null),
        ];
        return (
          b?.state === 1 && Math.abs(a.at - b.at) < 1.5 && b.controls === "0"
        );
      },
      "B plays along with A",
      10_000,
    );
    await B.getByRole("region", { name: "Video together: Fake video" }).waitFor(
      { timeout: 10_000 },
    );

    const host = await playerFrame(A);
    await host.evaluate(() => window.fake.pause());
    await t.until(
      async () => (await playerState(B)).state === 2,
      "B pauses with A",
      5000,
    );
    await host.evaluate(() => window.fake.seek(10));
    await t.until(
      async () => Math.abs((await playerState(B)).at - 10) < 1,
      "B moves with A",
      6000,
    );
    await host.evaluate(() => window.fake.play());
    await t.until(
      async () => (await playerState(B)).state === 1,
      "B plays again with A",
      5000,
    );

    // B's own stream volume, on the call's page, reaches the player.
    await showLarge(B);
    await viewB.getByRole("slider", { name: "Stream volume" }).fill("40");
    await t.until(
      async () => (await playerState(B)).volume === 40,
      "B's player at 40 %",
      5000,
    );
    await viewB
      .getByRole("button", { name: "Turn off the stream's sound" })
      .click();
    await t.until(
      async () => (await playerState(B)).muted,
      "B's player muted",
      5000,
    );
    await viewB
      .getByRole("button", { name: "Turn on the stream's sound" })
      .click();
    await viewB.getByRole("slider", { name: "Stream volume" }).fill("100");

    // A stops it; the next one opens for B without asking.
    await viewA
      .getByRole("button", { name: "Stop the video for everyone" })
      .click();
    await viewB.waitFor({ state: "detached", timeout: 10_000 });
    const again = await start("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await again.waitFor({ state: "detached" });
    await viewA.getByRole("button", { name: "Open YouTube" }).click();
    await t.until(
      async () => (await playerState(B).catch(() => null))?.state === 1,
      "B's player opens at once the next time",
      10_000,
    );
    await viewA
      .getByRole("button", { name: "Stop the video for everyone" })
      .click();
    await viewB.waitFor({ state: "detached", timeout: 10_000 });
  },
};
