// SPDX-License-Identifier: AGPL-3.0-only
// The blurred background of the camera (ADR 0171). Every picture given to
// WebRTC is measured, from the first one on: with the blur wanted, none goes
// out as the camera made it. Off and on during the call; kept off when the
// model cannot load; nothing is asked of anyone outside.
import { APP, freshAccount, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { joinVoice, showLarge } from "../lib/voice.mjs";

/** How sharp each picture given to WebRTC is, in order: `window.__sent`. */
const watchSent = () => {
  if (!location.protocol.startsWith("http")) return;
  // The browsers here draw without a graphics card.
  localStorage.setItem("nosilence.slowBlur", "1");
  const sent = (window.__sent = []);
  const seen = new WeakSet();
  const watch = async (track) => {
    if (track?.kind !== "video" || seen.has(track)) return;
    seen.add(track);
    const copy = track.clone();
    const reader = new MediaStreamTrackProcessor({
      track: copy,
    }).readable.getReader();
    const canvas = new OffscreenCanvas(320, 180);
    const paper = canvas.getContext("2d", { willReadFrequently: true });
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      // A copy goes on after the call has let go of its own.
      if (track.readyState === "ended") {
        value.close();
        return copy.stop();
      }
      paper.drawImage(value, 0, 0, 320, 180);
      value.close();
      const { data } = paper.getImageData(0, 0, 320, 180);
      let sharp = 0;
      for (let i = 4; i < data.length; i += 4)
        if (Math.abs(data[i + 1] - data[i - 3]) > 60) sharp++;
      sent.push(sharp);
    }
  };
  const { addTransceiver } = RTCPeerConnection.prototype;
  RTCPeerConnection.prototype.addTransceiver = function (track, ...rest) {
    void watch(track);
    return addTransceiver.call(this, track, ...rest);
  };
  const { replaceTrack } = RTCRtpSender.prototype;
  RTCRtpSender.prototype.replaceTrack = function (track) {
    void watch(track);
    return replaceTrack.call(this, track);
  };
};

export default {
  name: "background blur",
  async run(t) {
    const errors = [];
    const outside = new Set();
    const [me, friend] = await Promise.all(
      ["blurme", "blurfr"].map((n) => freshAccount(n)),
    );
    const page = await signedInPage(
      t.A.context().browser(),
      me,
      errors,
      (ctx) => {
        void ctx.addInitScript(watchSent);
        ctx.on("request", (r) => {
          const { protocol, hostname } = new URL(r.url());
          if (
            protocol.startsWith("http") &&
            hostname !== "localhost" &&
            hostname !== "127.0.0.1" &&
            hostname !== new URL(APP).hostname
          )
            outside.add(hostname);
        });
      },
    );
    const unsized = [];
    page.on("console", (m) => {
      if (/track dimensions/.test(m.text())) unsized.push(m.text());
    });
    const other = await signedInPage(t.A.context().browser(), friend, errors);
    try {
      const c = await freshCommunity(me, friend, "Blur");
      const sent = () => page.evaluate(() => window.__sent);
      const forget = () => page.evaluate(() => void (window.__sent.length = 0));
      const on = page.getByRole("button", { name: "Turn on camera" });
      const off = page.getByRole("button", { name: "Turn off camera" });

      // Chosen in the settings, with a preview.
      const openSettings = async () => {
        await page.goto(`${APP}/settings`);
        await page
          .getByRole("tab", { name: "Voice and video" })
          .or(page.getByRole("button", { name: "Voice and video" }))
          .first()
          .click();
      };
      await openSettings();
      const box = page.getByRole("checkbox", { name: "Blur my background" });
      t.expect(!(await box.isChecked()), "off until the user wants it");
      await box.check();
      await page.getByRole("button", { name: "Preview camera" }).click();
      const preview = page.getByLabel("Camera preview");
      await preview.waitFor({ timeout: 20_000 });
      await t.until(
        () => preview.evaluate((v) => v.videoWidth > 0 && v.readyState >= 2),
        "the preview plays with the blur",
        15_000,
      );
      await page.screenshot({ path: `${t.results}/blur-settings.png` });

      // In a call: blurred from the first picture.
      await joinVoice(t, page, c);
      await joinVoice(t, other, c);
      await on.click();
      await off.waitFor({ timeout: 25_000 });
      await t.until(
        async () => (await sent()).length >= 8,
        "the camera is sent",
        20_000,
      );
      const blurred = await sent();
      t.log(`sharp points, blurred: ${blurred.slice(0, 8)}`);
      const card = other.getByRole("button", { name: /'s camera large$/ });
      await t.until(
        () => card.locator("video").evaluate((v) => v.videoWidth > 0),
        "the other sees the video",
        20_000,
      );

      // Off during the call, from the user's own large picture.
      await page
        .getByRole("button", { name: "Show your camera large" })
        .click();
      const button = page.getByRole("button", { name: "Blur my background" });
      await showLarge(page);
      await button.waitFor();
      await page.screenshot({ path: `${t.results}/blur-large.png` });
      t.expect(
        (await button.getAttribute("aria-pressed")) === "true",
        "the button says it is on",
      );
      await forget();
      await button.click();
      await t.until(
        async () => {
          const now = await sent();
          return now.length >= 20 && Math.min(...now.slice(-5)) > 0;
        },
        "the picture is sharp again",
        20_000,
      );
      const plain = Math.min(...(await sent()).slice(-5));
      t.log(`sharp points, as it is: ${plain}`);
      t.expect(
        Math.max(...blurred) < plain / 3,
        `no picture went out unblurred (${Math.max(...blurred)} against ${plain})`,
      );

      // On again: the track changes to the blurred one, and stays with it.
      await button.click();
      await t.until(
        async () => {
          const now = await sent();
          return Math.max(...now.slice(-5)) < plain / 3;
        },
        "blurred again",
        25_000,
      );

      // Turned off and on: still none as the camera made it.
      await off.click();
      await on.waitFor();
      await forget();
      await on.click();
      await off.waitFor({ timeout: 25_000 });
      await t.until(
        async () => (await sent()).length >= 5,
        "the camera is sent again",
        20_000,
      );
      const again = await sent();
      t.expect(
        Math.max(...again) < plain / 3,
        `blurred from the first picture again (${again.slice(0, 5)})`,
      );
      await off.click();
      await on.waitFor();

      // The model cannot load: the camera stays off, and says why.
      await page.context().route("**/vision-*/**", (r) => r.abort());
      await joinVoice(t, page, c);
      await on.click();
      await page
        .getByText("could not be blurred, so your camera stayed off")
        .waitFor({ timeout: 20_000 });
      t.expect(await on.isVisible(), "no blur, no camera");
      t.expect((await sent()).length === 0, "nothing was sent");

      // Wanted during a call and it cannot: the picture stays, and so does
      // what the button says of it.
      await page.evaluate(() => {
        const key = "nosilence.voice-settings";
        const now = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(
          key,
          JSON.stringify({ ...now, cameraBlur: false }),
        );
      });
      await joinVoice(t, page, c);
      await on.click();
      await off.waitFor({ timeout: 25_000 });
      await page
        .getByRole("button", { name: "Show your camera large" })
        .click();
      await showLarge(page);
      await button.click();
      await page
        .getByText("The background could not be blurred.")
        .waitFor({ timeout: 20_000 });
      t.expect(
        (await button.getAttribute("aria-pressed")) === "false",
        "the button says it is off",
      );
      t.expect(await off.isVisible(), "the camera stays on");
      t.expect(
        outside.size === 0,
        `nothing outside was asked (${[...outside]})`,
      );
    } finally {
      await page.context().close();
      await other.context().close();
    }
    t.expect(unsized.length === 0, `LiveKit knows the size: ${unsized[0]}`);
    t.expect(errors.length === 0, `no page errors: ${errors.slice(0, 3)}`);
  },
};
