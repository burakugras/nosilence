// SPDX-License-Identifier: AGPL-3.0-only
// Illustrations (ADR 0048): faint line drawings in empty places and a big
// scene behind bare pages, in the theme's colours, never in the way of a
// click. Checked in both themes.
import { APP, call } from "../lib/api.mjs";

/** The drawing's opacity and colour, and what a click at its middle hits. */
const look = (locator) =>
  locator.evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    const style = getComputedStyle(svg);
    return {
      opacity: Number(style.opacity),
      color: style.color,
      width: Math.round(box.width),
      clickable: svg.contains(hit),
    };
  });

export default {
  name: "illustrations",
  async run(t) {
    const { A } = t;
    const { channel } = await call(
      `/api/communities/${t.community.id}/channels`,
      {
        method: "POST",
        cookie: t.a.cookie,
        body: { name: `quiet-${Date.now() % 100000}`, kind: "text" },
      },
    );

    for (const scheme of ["light", "dark"]) {
      await A.emulateMedia({ colorScheme: scheme });

      // Home: the scene behind the page, faint and out of the way.
      await A.goto(`${APP}/`);
      const meadow = A.locator('.main > svg.backdrop[data-scene="meadow"]');
      await meadow.waitFor({ timeout: 10_000 });
      const back = await look(meadow);
      t.expect(
        back.opacity > 0 && back.opacity <= 0.3,
        `the background scene stays in the background (${back.opacity})`,
      );
      t.expect(!back.clickable, "the background scene takes no click");
      t.expect(
        back.width >= 300,
        `the background scene is big (${back.width})`,
      );

      // An empty tab: a small drawing above the words.
      await A.getByRole("tab", { name: /^Blocked/ }).click();
      await A.getByRole("tab", { name: /^Pending/ }).click();
      const letters = A.locator('.empty-state svg[data-scene="letters"]');
      if (await A.getByText("No requests waiting.").isVisible())
        await letters.waitFor({ timeout: 5000 });
      await A.screenshot({
        path: `${t.results}/illustrations-home-${scheme}.png`,
      });

      // An empty channel says hello.
      await A.goto(APP + t.channelUrl(t.community, channel));
      const hello = A.locator('.empty-state svg[data-scene="hello"]');
      await hello.waitFor({ timeout: 10_000 });
      const small = await look(hello);
      t.expect(
        small.opacity > 0.5 && small.opacity <= 1,
        `the empty channel's drawing is clear (${small.opacity})`,
      );
      await A.screenshot({
        path: `${t.results}/illustrations-channel-${scheme}.png`,
      });
    }

    // One message in the quiet channel: the scene stays behind it.
    await A.emulateMedia({ colorScheme: "light" });
    await A.getByRole("textbox", { name: /^Message / }).fill("first");
    await A.keyboard.press("Enter");
    await A.getByRole("list", { name: "Messages" })
      .first()
      .getByText("first")
      .waitFor({ timeout: 10_000 });
    const behind = A.locator(".text-channel > svg.backdrop");
    await behind.waitFor({ timeout: 5000 });
    t.expect(
      !(await look(behind)).clickable,
      "the scene behind messages takes no click",
    );
    await A.screenshot({ path: `${t.results}/illustrations-few.png` });
    await A.emulateMedia({ colorScheme: null });
  },
};
