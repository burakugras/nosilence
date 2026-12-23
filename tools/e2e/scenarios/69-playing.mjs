// SPDX-License-Identifier: AGPL-3.0-only
// The game being played (ADR 0117). The desktop app finds it; here the
// development build's stand-in (`__nosilenceGames.found`) does. Nothing is
// shared before the one question is answered; then the game shows under the
// name in the members column, on the Friends page and on the person's card,
// with for how long, and goes when the game ends.
import { APP, freshCommunity } from "../lib/api.mjs";

export default {
  name: "playing",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `Playing ${Date.now().toString(36)}`);
    const found = (game) => B.evaluate((g) => window.__nosilenceGames.found(g), game);
    await B.goto(APP + t.channelUrl(c));
    await B.evaluate(() => localStorage.removeItem("nosilence.games.share"));
    await B.reload();
    await A.goto(APP + t.channelUrl(c));
    const members = A.getByRole("complementary", { name: "Members" });
    const row = members.getByRole("button", { name: new RegExp(t.b.user.display_name) });
    await row.waitFor();

    try {
      await B.waitForFunction(() => window.__nosilenceGames);
      await found("Stardew Valley");
      const ask = B.getByRole("dialog", { name: "Playing Stardew Valley?" });
      await ask.waitFor();
      await A.waitForTimeout(800);
      t.expect(
        (await row.locator(".game-line").count()) === 0,
        "nothing is shared before the answer",
      );

      await ask.getByRole("button", { name: "Show it" }).click();
      await ask.waitFor({ state: "hidden" });
      await row.locator(".game-line", { hasText: "Playing Stardew Valley" }).waitFor();
      await B.locator(".user-panel .game-line", { hasText: "Stardew Valley" }).waitFor();

      await row.click();
      await A.locator(".person-card .card-game", { hasText: /Playing Stardew Valley · \d+ min/ })
        .waitFor();
      await A.keyboard.press("Escape");

      await A.goto(`${APP}/friends`);
      await A.locator(".friend-rows li", { hasText: t.b.user.display_name })
        .locator(".game-line", { hasText: "Stardew Valley" })
        .waitFor();

      await found(null);
      await A.locator(".friend-rows .game-line").waitFor({ state: "detached" });
    } finally {
      await found(null).catch(() => {});
      await B.evaluate(() => localStorage.removeItem("nosilence.games.share"));
    }
  },
};
