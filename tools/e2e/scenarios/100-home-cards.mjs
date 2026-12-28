// SPDX-License-Identifier: AGPL-3.0-only
// Home as cards with a side (ADR 0173): rooms and places on one grid, the side
// at the page's edge, more than six places folded, a friend from Home chosen
// on Friends; narrow, all in one column; the greeting's mosaic (ADR 0174). Nothing is cut, in any theme.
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
  name: "home cards",
  async run(t) {
    const errors = [];
    const [me, talker, friend] = await Promise.all(
      ["hcme", "hctalk", "hcfriend"].map((n) => freshAccount(n)),
    );
    const browser = t.A.context().browser();
    const [mine, theirs, friends] = await Promise.all(
      [me, talker, friend].map((who) => signedInPage(browser, who, errors)),
    );
    await Promise.all(
      [
        [talker, "Talking Tara"],
        [friend, "Written Will"],
      ].map(([who, display_name]) =>
        call("/api/me/display_name", {
          method: "PUT",
          cookie: who.cookie,
          body: { display_name },
        }),
      ),
    );
    await befriend(me, talker);
    await befriend(me, friend);
    const talk = await directConversation(me, friend);
    const c = await freshCommunity(me, talker, "Card Club");
    // Seven channels and a conversation: more places than Home shows at once.
    const channels = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        call(`/api/communities/${c.id}/channels`, {
          method: "POST",
          cookie: me.cookie,
          body: { name: `topic-${i}`, kind: "text" },
        }),
      ),
    );

    /** The greeting's mosaic touches the page's top, left and right (ADR 0174). */
    const bandReaches = async (width, right) => {
      const page = await mine.locator(".main-scroll").evaluate((e) => {
        e.scrollTop = 0;
        const { x, y } = e.getBoundingClientRect();
        return { x, y, right: x + e.clientWidth };
      });
      const band = await mine.locator(".catch-up-band").boundingBox();
      t.expect(
        Math.abs(band.x - page.x) <= 1 &&
          Math.abs(band.y - page.y) <= 1 &&
          Math.abs(band.x + band.width - (right ?? page.right)) <= 1,
        `the mosaic reaches the page's edges at ${width}`,
      );
    };

    try {
      await mine.setViewportSize({ width: 1440, height: 900 });
      await mine.goto(`${APP}/`);
      await friends.goto(`${APP}/messages/${talk}`);
      await say(
        friends,
        "A longer message that needs more than two lines on a card of this size, so that its end is left out and every card keeps the same height as the others beside it",
      );
      await theirs.goto(APP + t.channelUrl(c));
      await say(theirs, `@${me.username} are you in?`);
      for (const { channel } of channels) {
        await theirs.goto(`${APP}/c/${c.id}/${channel.id}`);
        await say(theirs, `News in ${channel.name}`);
      }
      await joinVoice(t, theirs, c);

      const places = mine.getByRole("list", { name: "What is new" });
      const cards = places.getByRole("listitem");
      const more = mine.getByRole("button", { name: "Show all (8)" });
      await more.waitFor({ timeout: 15_000 });
      t.expect((await cards.count()) === 6, "six cards show at first");
      const rooms = mine.getByRole("list", { name: "Voice rooms" });
      await rooms.getByText("1 person talking").waitFor({ timeout: 15_000 });
      await mine.locator(".catch-up-preview.pending").first().waitFor({
        state: "detached",
      });
      await settled(mine);

      const box = (l) => l.boundingBox();
      const [room, first, second, side, main] = await Promise.all([
        box(rooms.getByRole("listitem").first()),
        box(cards.nth(0)),
        box(cards.nth(1)),
        box(mine.locator(".catch-up-side")),
        box(mine.locator(".main")),
      ]);
      t.expect(
        room.x === first.x && Math.abs(room.width - first.width) < 1,
        "rooms and places share one grid",
      );
      t.expect(first.height === second.height, "cards are of one height");
      // Up to a scroll bar, and at least to the bottom of the window.
      t.expect(
        side.x + side.width >= main.x + main.width - 16 &&
          side.y + side.height >= main.y + main.height - 2,
        "the side reaches the page's edges",
      );
      await bandReaches(1440, side.x);
      for (const theme of ["dark", "light"]) {
        await setLook(mine, theme, "violet");
        const bad = await axeViolations(mine, ".catch-up");
        t.expect(bad.length === 0, `accessible in ${theme}: ${bad}`);
        await mine.screenshot({ path: `${t.results}/home-cards-${theme}.png` });
      }

      await more.click();
      await t.until(
        async () => (await cards.count()) === 8,
        "all places show when asked",
      );
      await places.getByText(/News in topic-0/).waitFor({ timeout: 10_000 });

      // Narrow: one column, the side below, nothing past the edge.
      for (const width of [1000, 420]) {
        await mine.setViewportSize({ width, height: 900 });
        await settled(mine);
        const over = await mine
          .locator(".main-scroll")
          .evaluate((e) => e.scrollWidth - e.clientWidth);
        t.expect(over <= 0, `nothing is past the edge at ${width}`);
        await bandReaches(width);
        await mine.screenshot({ path: `${t.results}/home-cards-${width}.png` });
      }
      await mine.setViewportSize({ width: 1900, height: 900 });
      await settled(mine);
      await mine.screenshot({ path: `${t.results}/home-cards-1900.png` });
      await mine.setViewportSize({ width: 1440, height: 900 });

      // A card opens its place with a click anywhere on it.
      await cards.filter({ hasText: "Written Will" }).click();
      await mine.waitForURL(`${APP}/messages/${talk}`);
      await mine.goBack();

      // A friend on the side shows in full on Friends, though not the first.
      await mine
        .getByRole("complementary", { name: "What friends are doing" })
        .getByRole("link", { name: "Written Will" })
        .click();
      await mine
        .getByRole("complementary", { name: "Written Will" })
        .waitFor({ timeout: 10_000 });
      t.expect(true, "a friend from Home is the one shown on Friends");
    } finally {
      await mine.context().close();
      await theirs.context().close();
      await friends.context().close();
    }
    t.expect(errors.length === 0, `no page errors: ${errors.slice(0, 3)}`);
  },
};
