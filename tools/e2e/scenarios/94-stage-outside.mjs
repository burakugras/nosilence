// SPDX-License-Identifier: AGPL-3.0-only
// The stage outside the app (ADR 0166), in the browser's window over other
// programs: moved out, the stream plays on there in the app's look with the
// call's switches; the call's page says where it is; it comes back however the
// window ends. The desktop app opens its own window through the same code.
import { setLook } from "../lib/a11y.mjs";
import { joinVoice } from "../lib/voice.mjs";

const OUT = "Show in a window over other programs";

/** Reads or presses something in the window outside. */
const outside = (page, f, arg) =>
  page.evaluate(
    ([f, arg]) => {
      const win = window.documentPictureInPicture.window;
      return win
        ? new Function("win", "arg", `return (${f})(win, arg)`)(win, arg)
        : null;
    },
    [f.toString(), arg],
  );
const press = (page, label) =>
  outside(
    page,
    (win, label) =>
      win.document.querySelector(`button[aria-label="${label}"]`).click(),
    label,
  );
const frames = (page) =>
  outside(page, (win) => {
    const v = win.document.querySelector("video");
    return v ? v.getVideoPlaybackQuality().totalVideoFrames : -1;
  });

export default {
  name: "stage outside",
  async run(t) {
    const { A, B } = t;
    const name = t.a.user.display_name;
    await joinVoice(t, A);
    await joinVoice(t, B);
    await A.getByRole("button", { name: "Share your screen" }).click();
    await B.getByRole("button", { name: `Watch ${name}'s stream` }).click({
      timeout: 15_000,
    });
    const small = B.locator(".stage-float");
    await small.locator("video").waitFor({ timeout: 15_000 });

    // Out: it plays there, and nowhere in the app.
    await small.getByRole("button", { name: OUT }).click();
    await t.until(
      async () => (await frames(B)) > 5,
      "the stream plays outside",
      15_000,
    );
    t.expect(
      (await B.locator(".stream-view").count()) === 0,
      "no second one in the app",
    );
    const look = () =>
      outside(B, (win) => {
        const box = (s) =>
          win.document.querySelector(s).getBoundingClientRect();
        const view = box(".stream-view");
        const video = box("video");
        return {
          theme: win.document.documentElement.dataset.theme,
          fills:
            view.width === win.innerWidth && view.height === win.innerHeight,
          video: video.width === view.width && video.height === view.height,
          bar: win.getComputedStyle(
            win.document.querySelector(".stream-view-header"),
          ).position,
          names: [...win.document.querySelectorAll("button")].map(
            (b) => b.ariaLabel,
          ),
        };
      });
    await setLook(B, "dark", "ocean");
    await t.until(
      async () => (await look()).theme === "dark",
      "it follows the app's look",
    );
    const seen = await look();
    t.log(JSON.stringify(seen));
    t.expect(
      seen.fills && seen.video && seen.bar === "absolute",
      `the picture is all of the window: ${JSON.stringify(seen)}`,
    );

    // The call's switches work from there.
    await press(B, "Mute");
    const mute = B.getByRole("button", { name: "Mute", exact: true }).first();
    await t.until(
      async () => (await mute.getAttribute("aria-pressed")) === "true",
      "muted from outside",
    );
    await press(B, "Mute");

    // It stays while the app goes from page to page; the call's page says so.
    const before = await frames(B);
    await B.getByRole("link", { name: /^Home(,|$)/ })
      .first()
      .click();
    await t.until(
      async () => (await frames(B)) > before + 5,
      "it plays on while the app shows Home",
      15_000,
    );

    // Back in, by the window's own button; then out from the large one: the
    // call's page says where it is, with the way back.
    await press(B, "Bring back into the app");
    await small.locator("video").waitFor({ timeout: 10_000 });
    t.expect((await frames(B)) === null, "the window is closed");
    await small
      .getByRole("button", { name: "Show large, on the call's page" })
      .click();
    const large = B.locator(".stream-slot .stream-view");
    await large.getByRole("button", { name: OUT }).click();
    const away = B.locator(".stage-away");
    await away.waitFor();
    await t.until(async () => (await frames(B)) > 5, "outside again", 15_000);
    await B.screenshot({ path: `${t.results}/stage-away.png` });
    await away.getByRole("button", { name: "Bring back" }).click();
    await large.locator("video").waitFor({ timeout: 10_000 });

    // Closed by the system it comes back too.
    await large.getByRole("button", { name: OUT }).click();
    await t.until(async () => (await frames(B)) > 5, "a third time", 15_000);
    await outside(B, (win) => win.close());
    await large.locator("video").waitFor({ timeout: 10_000 });
    t.expect((await away.count()) === 0, "the line is gone");

    // Nothing left to show: the window goes too.
    await large.getByRole("button", { name: OUT }).click();
    await t.until(async () => (await frames(B)) > 5, "out once more", 15_000);
    await A.getByRole("button", { name: /^Your stream, / }).click();
    await A.getByRole("dialog", { name: "Your stream" })
      .getByRole("button", { name: "Stop sharing" })
      .click();
    await t.until(
      async () => (await frames(B)) === null,
      "the window closes with the stream",
      15_000,
    );
  },
};
