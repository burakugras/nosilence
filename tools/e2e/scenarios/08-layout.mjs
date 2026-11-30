// SPDX-License-Identifier: AGPL-3.0-only
// Nothing jumps: the voice and user panels stay put while switching
// communities, and the bell's list opens at its final size (PR #29).
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";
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

    // The bell's list: same size on its first frame as a second later.
    await t.B.goto(APP + t.channelUrl());
    await say(t.B, `a message for the bell ${Date.now()}`);
    await A.goto(APP + t.channelUrl(t.second));
    await A.goto(APP + t.channelUrl());
    await A.getByRole("button", {
      name: new RegExp(`^Notifications for ${t.community.name}`),
    }).waitFor();
    const sizes = await watchPositions(A, [".notification-list"], 1000, () =>
      A.getByRole("button", {
        name: new RegExp(`^Notifications for ${t.community.name}`),
      }).click(),
    );
    const shown = sizes.map((f) => f[0]).filter(Boolean);
    t.expect(shown.length > 0, "the bell list opens");
    const heights = new Set(shown.map((r) => r[2]));
    t.expect(
      heights.size === 1,
      `the bell list opens at its final height: ${[...heights].join(", ")} px`,
    );
    await A.keyboard.press("Escape");
  },
};
