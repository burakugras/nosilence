// SPDX-License-Identifier: AGPL-3.0-only
// Friends as cards with the chosen one beside (ADR 0172): what they do now,
// the last message with them, the communities shared; a request is a card of
// its own. In a narrow window the friend opens over their card.
import {
  APP,
  befriend,
  call,
  directConversation,
  freshAccount,
  freshCommunity,
} from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say, settled } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "friend side",
  async run(t) {
    const errors = [];
    const [me, inRoom, away, asker] = await Promise.all(
      ["fsme", "fsroom", "fsaway", "fsasker"].map((n) => freshAccount(n)),
    );
    const browser = t.A.context().browser();
    const [mine, theirs, awayPage, askerPage] = await Promise.all(
      [me, inRoom, away, asker].map((who) =>
        signedInPage(browser, who, errors),
      ),
    );
    await Promise.all(
      [
        [inRoom, "Roomy Rosa"],
        [away, "Away Anton"],
        [asker, "Asking Asli"],
      ].map(([who, display_name]) =>
        call("/api/me/display_name", {
          method: "PUT",
          cookie: who.cookie,
          body: { display_name },
        }),
      ),
    );
    await befriend(me, inRoom);
    const talk = await directConversation(me, away);
    await call("/api/friends", {
      method: "POST",
      cookie: asker.cookie,
      body: { user_id: me.user.id },
    });
    const c = await freshCommunity(me, inRoom, "Side Club");

    try {
      await awayPage.goto(`${APP}/messages/${talk}`);
      await say(awayPage, "See you on Friday");
      await awayPage.context().close();
      await askerPage.context().close();
      await joinVoice(t, theirs, c);

      await mine.setViewportSize({ width: 1440, height: 900 });
      await mine.goto(`${APP}/friends`);
      // The first one around is shown, with the community both are in.
      const rosa = mine.getByRole("complementary", { name: "Roomy Rosa" });
      await rosa.waitFor({ timeout: 15_000 });
      await rosa
        .getByRole("list", { name: "Communities in common" })
        .getByRole("link", { name: c.name })
        .waitFor({ timeout: 10_000 });
      await rosa.getByRole("button", { name: "Join" }).waitFor();

      // A request is a card before the friends.
      const cards = mine.locator(".friend-grid .friend-card");
      t.expect(
        /Asking Asli.*Wants to be your friend/.test(
          await cards.first().textContent(),
        ),
        "the request comes first, as a card",
      );
      await mine.screenshot({ path: `${t.results}/friend-side.png` });
      const wrong = [];
      for (const theme of ["light", "dark"]) {
        await setLook(mine, theme, "violet");
        wrong.push(...(await axeViolations(mine, ".friends-page")));
        await mine.screenshot({
          path: `${t.results}/friend-side-${theme}.png`,
        });
      }
      t.expect(wrong.length === 0, `accessible: ${wrong}`);

      // Someone who is away: the last message, opened on this device.
      // Accessible while it is still on its way, too.
      let arrive;
      const held = new Promise((done) => (arrive = done));
      const messages = `**/conversations/${talk}/messages*`;
      await mine.route(messages, (r) => held.then(() => r.continue()));
      await mine
        .getByRole("button", { name: "Away Anton", exact: true })
        .click();
      const anton = mine.getByRole("complementary", { name: "Away Anton" });
      await anton.locator(".friend-last .skeleton-bar").waitFor();
      const early = await axeViolations(mine, ".friend-side");
      t.expect(early.length === 0, `accessible while loading: ${early}`);
      arrive();
      await anton
        .getByRole("link", { name: /See you on Friday/ })
        .waitFor({ timeout: 15_000 });
      t.expect(
        (await anton.getByRole("list").count()) === 0,
        "no community in common, none shown",
      );

      // Accepted: a friend like the others.
      await cards.first().getByRole("button", { name: "Accept" }).click();
      await mine
        .getByRole("button", { name: "Asking Asli", exact: true })
        .waitFor({ timeout: 10_000 });
      t.expect(
        await anton.isVisible(),
        "who is looked at stays when the list changes",
      );

      // No room beside: over the card, inside the window.
      await mine.setViewportSize({ width: 900, height: 700 });
      await anton.waitFor({ state: "detached" });
      await mine
        .getByRole("button", { name: "Roomy Rosa", exact: true })
        .click();
      const over = mine.getByRole("dialog", { name: "Roomy Rosa" });
      await over.waitFor();
      await settled(mine);
      const box = await over.boundingBox();
      t.expect(
        box.y >= 0 && box.y + box.height <= 700 && box.x + box.width <= 900,
        `the friend stays inside the window: ${JSON.stringify(box)}`,
      );
      await mine.screenshot({ path: `${t.results}/friend-over.png` });
      await mine.keyboard.press("Escape");
      await over.waitFor({ state: "detached" });
    } finally {
      await mine.context().close();
      await theirs.context().close();
      await awayPage.context().close();
      await askerPage.context().close();
    }
    t.expect(errors.length === 0, `no page errors: ${errors.slice(0, 3)}`);
  },
};
