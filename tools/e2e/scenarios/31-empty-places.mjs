// SPDX-License-Identifier: AGPL-3.0-only
// Empty places (ADR 0055; the illustrations of ADR 0048 are gone): a small
// mark of four shapes above the words, in the theme's colours, and no
// drawing anywhere, behind a page or in an empty place. Both themes.
import { APP, call } from "../lib/api.mjs";

export default {
  name: "empty places",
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

      // Friends: no scene behind the page.
      await A.goto(`${APP}/friends`);
      await A.getByRole("tab", { name: /^Pending/ }).waitFor({ timeout: 10_000 });
      t.expect(
        (await A.locator(".main svg.backdrop, .illustration").count()) === 0,
        "no drawing behind the friends page",
      );

      // An empty channel: the mark above the words.
      await A.goto(APP + t.channelUrl(t.community, channel));
      const empty = A.locator(".text-channel .empty-state");
      await empty.waitFor({ timeout: 10_000 });
      t.expect(
        (await empty.locator(".empty-mark i").count()) === 4,
        "four shapes in the mark",
      );
      const colours = await empty
        .locator(".empty-mark i")
        .evaluateAll((is) => is.map((i) => getComputedStyle(i).backgroundColor));
      t.expect(
        new Set(colours).size >= 3,
        `the mark is in the theme's colours (${colours.join(", ")})`,
      );
      t.expect(
        (await A.locator(".text-channel svg.backdrop, .illustration").count()) === 0,
        "no drawing in the channel",
      );
      await A.screenshot({ path: `${t.results}/empty-channel-${scheme}.png` });
    }
    await A.emulateMedia({ colorScheme: null });
  },
};
