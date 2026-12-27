// SPDX-License-Identifier: AGPL-3.0-only
// A community's picture (ADR 0159): the owner places a photo in the square
// and saves it; members see it at once, an invite shows it before signing in,
// and removing it brings the mark back.
import { axeViolations } from "../lib/a11y.mjs";
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { png } from "../lib/png.mjs";
import { settled } from "../lib/ui.mjs";

/** Wide, so that it is cropped: a yellow sun on blue over a green hill. */
const photo = (sun) =>
  png(480, 320, (x, y) => {
    if (Math.hypot(x - 240, y - 130) < 70) return sun;
    return y > 230 + 20 * Math.sin(x / 40) ? [46, 160, 110] : [60, 90, 220];
  });

export default {
  name: "community picture",
  async run(t) {
    const { A, B } = t;
    const name = `E2E picture ${Date.now().toString(36)}`;
    const c = await freshCommunity(t.a, t.b, name);
    for (const p of [A, B]) {
      await p.goto(`${APP}/c/${c.id}`);
      await settled(p);
    }
    const rail = (p) =>
      p.locator("nav.community-nav").getByRole("link", { name }).first();
    const src = (p) =>
      rail(p)
        .locator(".community-mark img")
        .getAttribute("src", { timeout: 10_000 });
    await rail(B).locator(".community-mark").waitFor();
    t.expect(
      (await rail(B).locator(".community-mark .q").count()) === 4,
      "the mark shows without a picture",
    );

    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name });
    const part = settings.getByRole("region", { name: "Picture" });
    const choose = async (sun) => {
      await part.locator('input[type="file"]').setInputFiles({
        name: "sun.png",
        mimeType: "image/png",
        buffer: photo(sun),
      });
      const frame = part.getByRole("img", { name: /Your new picture/ });
      await frame.focus();
      await A.keyboard.press("ArrowRight");
      await A.screenshot({ path: `${t.results}/community-picture-crop.png` });
      await part.getByRole("button", { name: "Save picture" }).click();
      await part.getByRole("button", { name: "Change picture" }).waitFor();
    };
    await choose([255, 205, 60]);
    await part.locator(".community-mark img").waitFor();
    const first = await src(B);
    t.expect(first.startsWith("blob:"), "a member's list shows it at once");
    const flaws = await axeViolations(A);
    t.expect(flaws.length === 0, `axe: ${JSON.stringify(flaws)}`);
    await A.screenshot({ path: `${t.results}/community-picture-settings.png` });

    await B.locator(".lobby-band .community-mark img").waitFor();
    await B.screenshot({ path: `${t.results}/community-picture-lobby.png` });

    // Another picture replaces it everywhere.
    await choose([240, 90, 120]);
    await t.until(async () => (await src(B)) !== first, "the new one shows");

    // Before signing in, the invite shows it.
    const { url } = await call(`/api/communities/${c.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    const ctx = await A.context().browser().newContext({ locale: "en-US" });
    try {
      const O = await ctx.newPage();
      await O.goto(`${APP}/invite${new URL(url).search}`);
      await O.locator(".invite-card .community-mark img").waitFor();
      await O.screenshot({ path: `${t.results}/community-picture-invite.png` });
    } finally {
      await ctx.close();
    }

    await part.getByRole("button", { name: "Remove picture" }).click();
    await t.until(
      async () => (await rail(B).locator(".community-mark .q").count()) === 4,
      "removed, the mark shows again",
    );
    await A.keyboard.press("Escape");
  },
};
