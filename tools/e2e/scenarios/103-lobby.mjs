// SPDX-License-Identifier: AGPL-3.0-only
// The lobby (ADR 0177): who is in voice sits in the band's circles, in full
// sight and never behind the name; rooms and channels are cards, a channel's
// with its newest message; Join and Leave work from the room's card.
import { APP } from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { say, settled } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

/** The people in the band: inside it, clear of the name and of each other. */
const seats = (page) =>
  page.evaluate(() => {
    const box = (e) => {
      const { left, right, top, bottom } = e.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const over = (a, b, by) =>
      a.left < b.right - by &&
      b.left < a.right - by &&
      a.top < b.bottom - by &&
      b.top < a.bottom - by;
    const band = box(document.querySelector(".lobby-band"));
    const name = box(document.querySelector(".lobby-name"));
    const all = [...document.querySelectorAll(".lobby-seat")].map(box);
    return {
      count: all.length,
      inside: all.every((s) => s.left >= band.left && s.right <= band.right),
      clear: all.every(
        (s, i) =>
          !over(s, name, 12) && all.every((o, j) => i === j || !over(s, o, 1)),
      ),
    };
  });

export default {
  name: "lobby",
  async run(t) {
    const { A, B } = t;
    const c = t.community;
    await A.setViewportSize({ width: 1440, height: 900 });
    await A.goto(APP + t.channelUrl());
    const word = `lobby ${Date.now() % 100000}`;
    await say(A, word);

    await B.setViewportSize({ width: 1440, height: 900 });
    await B.goto(`${APP}/c/${c.id}`);
    await B.locator(".lobby-room").first().waitFor();
    await B.locator(".catch-up-card", { hasText: word }).waitFor();
    t.expect((await seats(B)).count === 0, "nobody in the band yet");

    // A joins: a circle in the band, a picture on the room's card.
    await joinVoice(t, A);
    await B.locator(".lobby-seat").waitFor({ timeout: 10_000 });
    const card = B.locator(".lobby-room").filter({ has: B.locator("ul") });
    await card.waitFor();

    // B joins from the card and leaves from it.
    await card.getByRole("button", { name: /from the lobby$/ }).click();
    await t.until(
      async () => (await seats(B)).count === 2,
      "both sit in the band",
      20_000,
    );
    await B.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    // The test microphone sounds: in one's own call a circle grows.
    await B.locator(".lobby-seat.speaking")
      .first()
      .waitFor({ timeout: 15_000 });

    for (const [width, theme] of [
      [1440, "light"],
      [1440, "dark"],
      [900, "light"],
      [390, "light"],
    ]) {
      await B.setViewportSize({ width, height: 900 });
      await setLook(B, theme);
      await B.locator(".lobby-room").first().waitFor();
      await settled(B);
      const s = await seats(B);
      t.expect(
        s.count === 2 && s.inside && s.clear,
        `seats at ${width}px, ${theme}: ${JSON.stringify(s)}`,
      );
      const wide = await B.locator(".main-scroll").evaluate(
        (m) => m.scrollWidth - m.clientWidth,
      );
      t.expect(wide <= 0, `nothing sticks out at ${width}px (${wide})`);
      const bad = await axeViolations(B, ".lobby");
      t.expect(bad.length === 0, `accessible at ${width}px, ${theme}: ${bad}`);
      await B.screenshot({ path: `${t.results}/lobby-${width}-${theme}.png` });
    }

    await B.setViewportSize({ width: 1440, height: 900 });
    await card.getByRole("button", { name: "Leave", exact: true }).click();
    await t.until(
      async () => (await seats(B)).count === 1,
      "B left the band",
      10_000,
    );

    // A person's circle opens their room.
    await B.locator(".lobby-seat").click();
    await B.waitForURL(/\/c\/[^/]+\/[^/]+$/);
  },
};
