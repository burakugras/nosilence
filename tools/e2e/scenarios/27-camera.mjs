// SPDX-License-Identifier: AGPL-3.0-only
// The camera in a call (ADR 0044): off on joining; on, it shows live on the
// call cards (the user's own mirrored), received small; a click shows it
// large above the chat at a bigger layer; off again, it goes for everyone.
// The voice settings preview the camera, mirrored.
import { APP } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

/** The video's size if it plays, else null. */
const playing = (locator) =>
  locator.evaluate((v) =>
    v.videoWidth > 0 && !v.paused && v.readyState >= 2
      ? { w: v.videoWidth, h: v.videoHeight }
      : null,
  );

export default {
  name: "camera",
  async run(t) {
    const { A, B } = t;
    const name = t.a.user.display_name;
    await joinVoice(t, A);
    await joinVoice(t, B);

    // Off on joining.
    const turnOn = A.getByRole("button", { name: "Turn on camera" });
    await turnOn.waitFor({ timeout: 10_000 });
    t.expect(
      (await A.locator(".voice-card video").count()) === 0,
      "the camera is off on joining",
    );

    await turnOn.click();
    await A.getByRole("button", { name: "Turn off camera" }).waitFor({
      timeout: 15_000,
    });

    // A sees themselves, mirrored.
    const own = A.getByRole("button", { name: "Show your camera large" });
    await own.waitFor({ timeout: 10_000 });
    await t.until(
      async () => !!(await playing(own.locator("video"))),
      "A sees their own camera",
      15_000,
    );
    t.expect(
      await own
        .locator("video")
        .evaluate((v) => getComputedStyle(v).transform !== "none"),
      "the user's own camera is mirrored",
    );

    // B sees A on the card, unmirrored, at a small layer.
    const card = B.getByRole("button", { name: `Show ${name}'s camera large` });
    await card.waitFor({ timeout: 15_000 });
    let small;
    await t.until(
      async () => !!(small = await playing(card.locator("video"))),
      "B sees A's camera on the card",
      20_000,
    );
    t.expect(
      await card
        .locator("video")
        .evaluate((v) => getComputedStyle(v).transform === "none"),
      "others see the camera as it is",
    );
    t.expect(small.w < 1280, `the card gets a small layer (${small.w}p wide)`);

    // A click shows it on the stage, and there at a bigger layer.
    await card.click();
    const stage = B.getByRole("region", { name: `${name}'s camera` });
    await stage.waitFor({ timeout: 10_000 });
    t.expect(
      (await B.getByRole("textbox", { name: /^Message / }).count()) === 1,
      "the chat stays in use beside the small video",
    );
    // Away from the call's page it is small (ADR 0163); there it is large.
    await stage
      .getByRole("button", { name: "Show large, on the call's page" })
      .click();
    await B.locator(".stream-slot .camera-stage").waitFor();
    t.expect(
      (await B.getByRole("textbox", { name: /^Message / }).count()) === 1,
      "the call's chat is below it",
    );
    let large;
    await t.until(
      async () =>
        !!(large = await playing(stage.locator("video"))) && large.w > small.w,
      "the large video is received at a bigger layer",
      20_000,
    );
    t.log?.(
      `camera layers: card ${small.w}x${small.h}, large ${large.w}x${large.h}`,
    );
    await B.screenshot({ path: `${t.results}/camera-B-large.png` });
    await A.screenshot({ path: `${t.results}/camera-A-cards.png` });

    // A turns it off: B's large video and card video go.
    await A.getByRole("button", { name: "Turn off camera" }).click();
    await stage.waitFor({ state: "detached", timeout: 15_000 });
    await card.waitFor({ state: "detached", timeout: 10_000 });
    t.expect(true, "a camera turned off goes for everyone");
    await A.getByRole("button", { name: "Turn on camera" }).waitFor();

    // The voice settings preview the camera, mirrored.
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
    await A.goto(`${APP}/settings`);
    await A.getByRole("tab", { name: "Voice and video" })
      .or(A.getByRole("button", { name: "Voice and video" }))
      .first()
      .click();
    await A.getByRole("button", { name: "Preview camera" }).click();
    const preview = A.getByLabel("Camera preview");
    await t.until(
      async () => !!(await playing(preview)),
      "the settings preview the camera",
      10_000,
    );
    await A.screenshot({ path: `${t.results}/camera-A-settings.png` });
    await A.getByRole("button", { name: "Stop preview" }).click();
    await preview.waitFor({ state: "detached" });
    await A.keyboard.press("Escape");
  },
};
