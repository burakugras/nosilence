// SPDX-License-Identifier: AGPL-3.0-only
// Nothing jumps: the voice and user panels stay put while switching
// communities (PR #29).
import { joinVoice } from "../lib/voice.mjs";

/** Positions of `selectors` on every frame for `ms`, started before `act`. */
async function watchPositions(page, selectors, ms, act) {
  await page.evaluate(
    ({ selectors, ms }) => {
      window.__frames = [];
      const end = performance.now() + ms;
      const tick = () => {
        window.__frames.push(
          selectors.map((s) => {
            // Layout height (offsetHeight): the opening animation's scale is not a jump.
            const el = document.querySelector(s);
            const r = el?.getBoundingClientRect();
            return r
              ? [Math.round(r.top), Math.round(r.left), el.offsetHeight]
              : null;
          }),
        );
        if (performance.now() < end) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { selectors, ms },
  );
  await act();
  await page.waitForTimeout(ms + 100);
  return page.evaluate(() => window.__frames);
}

export default {
  name: "layout",
  async run(t) {
    const { A } = t;
    await joinVoice(t, A);
    const panels = [".voice-panel", ".user-panel"];
    for (const target of [t.second, t.community]) {
      const frames = await watchPositions(A, panels, 1500, () =>
        A.getByRole("navigation", { name: "Communities" })
          .getByRole("link", { name: new RegExp(`^${target.name}`) })
          .click(),
      );
      panels.forEach((sel, i) => {
        const seen = new Set(frames.map((f) => JSON.stringify(f[i])));
        t.expect(
          seen.size === 1 && !seen.has("null"),
          `${sel} stays put when opening ${target.name}: ${[...seen].join(" ")}`,
        );
      });
    }
  },
};
