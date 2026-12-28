// SPDX-License-Identifier: AGPL-3.0-only
// The small stage (ADR 0163): away from the call's page a watched stream goes
// on in a corner, the same player from page to page; it moves, grows, and
// leads back; the whiteboard opens on the call's page and is small elsewhere.
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

const small = (page) => page.locator(".stage-float");
const box = (locator) =>
  locator.evaluate((e) => {
    const { left, right, top, bottom, width, height } =
      e.getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  });
const playing = (page) =>
  page
    .locator(".stream-view video")
    .evaluate((v) => v.videoWidth > 0 && !v.paused && v.readyState >= 2);

export default {
  name: "small stage",
  async run(t) {
    const { A, B } = t;
    const name = t.a.user.display_name;
    await joinVoice(t, A);
    await joinVoice(t, B);
    await A.getByRole("button", { name: "Share your screen" }).click();
    await A.getByRole("button", { name: /^Your stream, / }).waitFor({
      timeout: 15_000,
    });

    // Watched from a text channel: small, above the message box.
    await B.getByRole("button", { name: `Watch ${name}'s stream` }).click({
      timeout: 15_000,
    });
    const view = B.getByRole("region", { name: `${name}'s screen` });
    await view.waitFor();
    await t.until(() => playing(B), "the stream plays in the corner", 15_000);
    await settled(B);
    const inPlace = async (what) => {
      const s = await box(small(B));
      const main = await box(B.locator("#main"));
      const header = await box(B.locator("#main .main-header").first());
      const composer = B.locator("#main .composer-area").first();
      const floor = (await composer.count())
        ? (await box(composer)).top
        : main.bottom;
      t.expect(
        s.left >= main.left &&
          s.right <= main.right &&
          s.top >= header.bottom &&
          s.bottom <= floor,
        `${what}: inside the page, off the header and the message box: ${JSON.stringify({ s, main, header, floor })}`,
      );
      return s;
    };
    const first = await inPlace("at first");
    t.expect(Math.round(first.width) === 320, `320 px wide: ${first.width}`);
    for (const theme of ["light", "dark"]) {
      await setLook(B, theme, "violet");
      const flaws = await axeViolations(B, ".stage-float");
      t.expect(flaws.length === 0, `axe ${theme}: ${flaws.join(" ; ")}`);
      await B.screenshot({ path: `${t.results}/small-stage-${theme}.png` });
    }
    await setLook(B, "light", "violet");

    // The same player goes on from page to page.
    await view.locator("video").evaluate((v) => (v.dataset.first = "yes"));
    await B.locator(".side-list").getByText("Lobby", { exact: true }).click();
    await B.locator(".lobby").waitFor();
    await inPlace("in the lobby");
    await B.screenshot({ path: `${t.results}/small-stage-lobby.png` });
    await B.getByRole("link", { name: /^Home(,|$)/ })
      .first()
      .click();
    await B.locator(".lobby").waitFor({ state: "detached" });
    await settled(B);
    await inPlace("at Home");
    t.expect(
      (await view.locator("video").getAttribute("data-first")) === "yes" &&
        (await playing(B)),
      "the player was not started again",
    );

    // Dragged to the other corner; the arrows and a click move it too.
    const grab = await box(view.locator(".stream-view-header strong"));
    const main = await box(B.locator("#main"));
    await B.mouse.move(grab.left + 10, grab.top + 5);
    await B.mouse.down();
    await B.mouse.move(main.left + 200, main.top + 120, { steps: 6 });
    await B.mouse.up();
    const corner = () => small(B).getAttribute("data-corner");
    t.expect(
      (await corner()) === "top-left",
      `dragged to the top left: ${await corner()}`,
    );
    const move = view.getByRole("button", { name: /^Move the window/ });
    await move.click();
    t.expect(
      (await corner()) === "top-right",
      `a click goes on: ${await corner()}`,
    );
    await move.press("ArrowDown");
    t.expect(
      (await corner()) === "bottom-right",
      `an arrow: ${await corner()}`,
    );

    // Made larger from its inner corner; both are kept after a reload.
    const edge = await box(
      view.getByRole("separator", { name: "Window size" }),
    );
    await B.mouse.move(edge.left + 8, edge.top + 8);
    await B.mouse.down();
    await B.mouse.move(edge.left - 92, edge.top - 40, { steps: 5 });
    await B.mouse.up();
    const wide = await inPlace("made larger");
    t.expect(Math.abs(wide.width - 420) <= 2, `100 px wider: ${wide.width}`);

    // A small window has room for it as well.
    for (const [width, height] of [
      [720, 640],
      [420, 520],
    ]) {
      await B.setViewportSize({ width, height });
      await settled(B);
      await inPlace(`at ${width}x${height}`);
      await B.screenshot({ path: `${t.results}/small-stage-${width}.png` });
    }
    await B.setViewportSize({ width: 1280, height: 900 });

    // Back to the call's page: large, and no small one.
    await view
      .getByRole("button", { name: "Show large, on the call's page" })
      .click();
    await B.locator(".stream-slot .stream-view").waitFor();
    await t.until(() => playing(B), "it plays large", 15_000);
    t.expect(
      !(await small(B).isVisible()),
      "no small window on the call's page",
    );
    await B.goBack();
    await small(B).waitFor();
    await view.getByRole("button", { name: "Stop watching" }).click();
    await small(B).waitFor({ state: "hidden" });

    // The whiteboard: opened to draw on the call's page, looked at elsewhere.
    await B.goto(APP + t.channelUrl());
    await joinVoice(t, B);
    await B.getByRole("button", {
      name: "Together: a video or the whiteboard",
    }).click();
    await B.getByRole("dialog", { name: "Together: a video or the whiteboard" })
      .getByRole("button", { name: /^Whiteboard/ })
      .click();
    await B.locator(".stream-slot .board-tools").waitFor();
    const paper = await box(B.locator(".board-canvas"));
    await B.mouse.move(paper.left + 40, paper.top + 40);
    await B.mouse.down();
    await B.mouse.move(paper.right - 40, paper.bottom - 40, { steps: 8 });
    await B.mouse.up();
    const boardA = A.getByRole("region", { name: "Whiteboard" });
    await boardA.waitFor({ timeout: 10_000 });
    t.expect(
      (await A.locator(".stage-float .board-canvas").count()) === 1,
      "small for A",
    );
    t.expect((await A.locator(".board-tools").count()) === 0, "without tools");
    await settled(A);
    await A.screenshot({ path: `${t.results}/small-stage-board.png` });
  },
};
