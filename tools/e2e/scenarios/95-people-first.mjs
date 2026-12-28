// SPDX-License-Identifier: AGPL-3.0-only
// People first (ADR 0168): Home starts with the voice rooms, never says that
// a room without friends is empty, counts the mentions apart from the new
// messages, and with all of it read shows where the user left off. Friends
// are found by a part of their name.
import {
  APP,
  befriend,
  call,
  freshAccount,
  freshCommunity,
} from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say, settled } from "../lib/ui.mjs";

export default {
  name: "people first",
  async run(t) {
    const errors = [];
    const [me, friend, other] = await Promise.all(
      ["pfme", "pffriend", "pfother"].map((n) => freshAccount(n)),
    );
    const browser = t.A.context().browser();
    const [mine, theirs, third] = await Promise.all(
      [me, friend, other].map((who) => signedInPage(browser, who, errors)),
    );
    await Promise.all(
      [
        [friend, "Quiet Quentin"],
        [other, "Loud Lola"],
      ].map(([who, display_name]) =>
        call("/api/me/display_name", {
          method: "PUT",
          cookie: who.cookie,
          body: { display_name },
        }),
      ),
    );
    await befriend(me, friend);
    await befriend(me, other);
    const c = await freshCommunity(me, friend, "People First");

    try {
      // The channel is where the user was last.
      await mine.goto(APP + t.channelUrl(c));
      await say(mine, "First words");
      await mine.goto(`${APP}/`);

      // Two messages, one of them with the user's name.
      await theirs.goto(APP + t.channelUrl(c));
      await say(theirs, "Shall we start at nine?");
      await say(theirs, `@${me.username} are you in?`);
      const waiting = mine.getByRole("list", { name: "What is new" });
      const row = waiting.getByRole("listitem").filter({ hasText: c.name });
      await t.until(
        async () =>
          (await row.locator(".catch-up-count [aria-hidden]").textContent()) ===
          "@1",
        "the badge counts the one mention",
      );
      t.expect(
        (await row.textContent()).includes("2 new messages, Mention"),
        "its words count both messages",
      );

      // No friend in the room: said so, with Join.
      const room = mine
        .getByRole("list", { name: "Voice rooms" })
        .getByRole("listitem")
        .filter({ hasText: c.name });
      t.expect(
        (await room.textContent()).includes("no friends here yet") &&
          (await room.getByRole("button", { name: "Join" }).count()) === 1,
        "a room without friends can be joined, and is not called empty",
      );

      // All read: the last places, without counts.
      await mine.getByRole("button", { name: "Mark all read" }).click();
      const left = mine.getByRole("list", { name: "Where you left off" });
      await left
        .getByRole("listitem")
        .filter({ hasText: c.name })
        .waitFor({ timeout: 10_000 });
      t.expect(
        (await left.locator(".catch-up-count").count()) === 0,
        "where the user left off shows after all is read",
      );

      // Friends: a part of the name finds one, in either group.
      await mine.goto(`${APP}/friends`);
      const search = mine.getByRole("searchbox", {
        name: "Search your friends",
      });
      await search.waitFor({ timeout: 10_000 });
      const people = mine.locator(".friend-rows > li");
      await t.until(
        async () => (await people.count()) === 2,
        "both friends are listed",
      );
      await search.fill("lola");
      await settled(mine);
      t.expect(
        (await people.count()) === 1 &&
          (await people.first().textContent()).includes("Loud Lola"),
        "the search finds a friend by a part of the name",
      );
    } finally {
      await mine.context().close();
      await theirs.context().close();
      await third.context().close();
    }
    t.expect(errors.length === 0, `no page errors: ${errors.slice(0, 3)}`);
  },
};
