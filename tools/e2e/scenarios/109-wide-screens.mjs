// SPDX-License-Identifier: AGPL-3.0-only
// Wide windows (ADR 0184): two blocks side by side on Home, Friends and in the
// lobby, one under the other when there is less room; a long message's line
// stays readable; a long community name keeps its distance from both edges.
import {
  APP,
  befriend,
  freshAccount,
  freshCommunity,
  call,
} from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say, settled } from "../lib/ui.mjs";

/** Whether the second box begins beside the first, at the same height. */
const beside = async (first, second) => {
  const a = await first.boundingBox();
  const b = await second.boundingBox();
  return b.x >= a.x + a.width && Math.abs(a.y - b.y) < 2;
};
const wide = { width: 1920, height: 1080 };
const usual = { width: 1280, height: 900 };

export default {
  name: "wide screens",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      "The weekend players and their oldest friends",
    );
    // A friend who is away, beside the one who is here.
    const away = await freshAccount("wideaway");
    const page = await signedInPage(A.context().browser(), away, []);
    await befriend(t.a, t.b);
    await befriend(t.a, away);
    await page.context().close();

    await A.setViewportSize(wide);
    await A.goto(APP + t.channelUrl(c));
    await B.goto(APP + t.channelUrl(c));
    await settled(A);
    await say(B, "Shall we take the northern pass first? ".repeat(8));
    const text = A.locator(".message-text", { hasText: "northern pass" });
    await text.waitFor();
    const line = (await text.boundingBox()).width;
    t.expect(line > 500 && line < 800, `a line of ${Math.round(line)} px`);

    const blocks = (within) => A.locator(`${within} > .home-block`);
    const check = async (what, path, first, second) => {
      await A.setViewportSize(wide);
      await A.goto(APP + path);
      await settled(A);
      await second.waitFor();
      await t.until(() => beside(first, second), `${what}: side by side`);
      await A.screenshot({ path: `${t.results}/wide-${what}.png` });
      await A.setViewportSize(usual);
      await t.until(async () => {
        const a = await first.boundingBox();
        const b = await second.boundingBox();
        return b.y >= a.y + a.height && Math.abs(a.x - b.x) < 2;
      }, `${what}: one under the other with less room`);
    };
    await check(
      "home",
      "/",
      blocks(".catch-up-main").nth(0),
      blocks(".catch-up-main").nth(1),
    );
    await check(
      "friends",
      "/friends",
      blocks(".friends-main").nth(0),
      blocks(".friends-main").nth(1),
    );
    await check(
      "lobby",
      `/c/${c.id}`,
      A.locator(".lobby-rooms"),
      A.locator(".lobby-rooms + div"),
    );

    // The name's card, in a narrow window: as far from the right as from the left.
    await A.setViewportSize({ width: 560, height: 800 });
    const gaps = await A.locator(".lobby-name").evaluate((e) => {
      const name = e.getBoundingClientRect();
      const band = e.closest(".lobby-band").getBoundingClientRect();
      return [name.left - band.left, band.right - name.right];
    });
    t.expect(
      gaps[1] >= gaps[0] - 1,
      `the name keeps clear of both edges: ${gaps}`,
    );
    await A.setViewportSize(usual);
    await call(`/api/friends/${away.user.id}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
  },
};
