// SPDX-License-Identifier: AGPL-3.0-only
// Drawing on a stream (ADR 0182): a viewer's line and its "look here" ring
// reach the one who shares, on their own view of the stream and at the same
// place; the lines go by themselves; the sharer's no takes them away and
// disables the viewer's pencil, their yes brings it back.
import { axeViolations } from "../lib/a11y.mjs";
import { joinVoice, showLarge } from "../lib/voice.mjs";

/** The drawn part of a page's canvas: its middle in shares of the picture. */
const drawn = (page) =>
  page.locator(".ink-layer").evaluate((c) => {
    if (!c.width || !c.height) return null;
    const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    let n = 0;
    let x = 0;
    let y = 0;
    for (let i = 3; i < data.length; i += 4)
      if (data[i] > 200) {
        const p = (i - 3) / 4;
        n++;
        x += p % c.width;
        y += Math.floor(p / c.width);
      }
    return n ? { x: x / n / c.width, y: y / n / c.height } : null;
  });
const near = (p, x, y) =>
  !!p && Math.abs(p.x - x) < 0.04 && Math.abs(p.y - y) < 0.05;

export default {
  name: "draw on stream",
  async run(t) {
    const { A, B } = t;
    const name = t.a.user.display_name;
    await joinVoice(t, A);
    await joinVoice(t, B);
    await A.getByRole("button", { name: "Share your screen" }).click();
    await B.getByRole("button", { name: `Watch ${name}'s stream` }).click({
      timeout: 15_000,
    });
    await showLarge(B);
    const pencil = B.getByRole("button", { name: "Draw on the stream" });
    const stage = B.locator(".stream-slot .stream-view");
    await t.until(
      () => stage.locator("video").evaluate((v) => v.videoWidth > 0),
      "the stream plays",
      15_000,
    );
    await stage.hover();
    await pencil.click();
    const canvas = B.locator(".ink-layer");
    const draw = async (from, to) => {
      const box = await canvas.boundingBox();
      const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height];
      await B.mouse.move(...at(from));
      await B.mouse.down();
      if (to) await B.mouse.move(...at(to), { steps: 8 });
      await B.mouse.up();
    };

    // The one who shares is told, and opens their own stream.
    await draw([0.2, 0.4], [0.4, 0.4]);
    await A.getByText(/is drawing on your stream/).waitFor({ timeout: 10_000 });
    const live = A.getByRole("button", { name: /^Your stream, / });
    await live.click();
    const menu = A.getByRole("dialog", { name: "Your stream" });
    await menu.screenshot({ path: `${t.results}/draw-menu.png` });
    await menu.getByRole("button", { name: "See your stream" }).click();
    const own = A.getByRole("region", { name: "Your stream" });
    await own.waitFor();
    t.expect(
      (await own
        .getByRole("button", { name: /the stream's sound/ })
        .count()) === 0,
      "no sound of one's own",
    );

    // Gone by itself; then a ring, at the same place for both.
    await t.until(
      async () => (await drawn(B)) === null,
      "the line goes by itself",
      9_000,
    );
    await draw([0.7, 0.3]);
    await t.until(
      async () => near(await drawn(B), 0.7, 0.3),
      "the viewer sees the ring",
      4_000,
    );
    await t.until(
      async () => (await drawn(A)) !== null,
      "the sharer sees something",
      4_000,
    );
    // A's has the name beside the ring, so its middle lies a little further.
    const seen = await drawn(A);
    t.expect(
      seen && seen.x > 0.66 && seen.x < 0.82 && Math.abs(seen.y - 0.3) < 0.05,
      `the sharer sees it there: ${JSON.stringify(seen)}`,
    );
    await draw([0.2, 0.7], [0.5, 0.6]);
    await B.screenshot({ path: `${t.results}/draw-viewer.png` });
    await A.screenshot({ path: `${t.results}/draw-sharer.png` });
    const found = await axeViolations(B, ".stream-view");
    t.expect(found.length === 0, `accessible: ${JSON.stringify(found)}`);

    // Ctrl+Z takes both away, Escape puts the pen down.
    await B.keyboard.press("Control+z");
    await B.keyboard.press("Control+z");
    await t.until(async () => (await drawn(B)) === null, "undone");
    await B.keyboard.press("Escape");
    t.expect(
      (await B.locator(".ink-tools").count()) === 0,
      "Escape puts the pen down",
    );

    // The sharer's no, and yes again.
    await stage.hover();
    await pencil.click();
    await draw([0.3, 0.3], [0.6, 0.6]);
    await live.click();
    const may = menu.getByRole("checkbox", { name: "Viewers may draw on it" });
    await may.uncheck();
    const off = B.getByRole("button", {
      name: `${name} does not want drawing on their stream`,
    });
    await off.waitFor();
    t.expect(await off.isDisabled(), "the pencil is off");
    await t.until(
      async () => (await drawn(B)) === null,
      "the no takes the lines away",
      2_000,
    );
    await may.check();
    await pencil.waitFor();
    await A.keyboard.press("Escape");

    // In a game, the sharer has it in the window over other programs.
    await own
      .getByRole("button", { name: "Show in a window over other programs" })
      .click();
    const outside = () =>
      A.evaluate(() => {
        const c =
          window.documentPictureInPicture.window?.document.querySelector(
            ".ink-layer",
          );
        if (!c?.width) return false;
        const { data } = c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height);
        return data.some((v, i) => i % 4 === 3 && v > 200);
      });
    await stage.hover();
    if ((await pencil.getAttribute("aria-pressed")) !== "true")
      await pencil.click();
    await draw([0.3, 0.3], [0.6, 0.5]);
    await t.until(outside, "drawn in the window outside", 4_000);

    // The share ends: the sharer's own view goes at once.
    await live.click();
    await menu.getByRole("button", { name: "Stop sharing" }).click();
    await t.until(
      () => A.evaluate(() => !window.documentPictureInPicture.window),
      "the window closes with the share",
      5_000,
    );
    t.expect((await own.count()) === 0, "nothing of it stays in the app");
  },
};
