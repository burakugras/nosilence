// SPDX-License-Identifier: AGPL-3.0-only
// A friend request counts on Home and on the Friends row, live; sending one
// does not move the page (the message line keeps its place, ADR 0168).
import { APP, call } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";

const top = (locator) =>
  locator.evaluate((el) => Math.round(el.getBoundingClientRect().top));

export default {
  name: "friend requests",
  async run(t) {
    const { A, B } = t;
    // A and B stop being friends, so B can ask again.
    await call(`/api/friends/${t.b.user.id}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
    // The username scenario may have changed A's name: ask for the current one.
    const { username } = (await call("/api/me", { cookie: t.a.cookie })).user;
    await A.goto(APP + t.channelUrl());
    await B.goto(`${APP}/friends`);

    const rail = A.getByRole("navigation", { name: "Communities" });
    const homeCount = async () =>
      Number(
        /(\d+) unread/.exec(
          await rail.getByRole("link", { name: /^Home/ }).textContent(),
        )?.[1] ?? 0,
      );
    // What is unread already, as the server has it: the page may not know yet.
    const { conversations } = await call("/api/conversations", {
      cookie: t.a.cookie,
    });
    const before = conversations.reduce((sum, c) => sum + c.unread, 0);
    await t.until(
      async () => (await homeCount()) === before,
      `Home counts the ${before} unread messages`,
    );

    // B sends the request; what is below the form stays where it was.
    const heading = B.locator(".message-slot");
    const addButton = B.getByRole("button", { name: "Add a friend" });
    await addButton.or(heading).first().waitFor();
    await settled(B);
    // With no friends left the form is there already.
    if (await addButton.isVisible()) await addButton.click();
    await heading.waitFor();
    // The page slides in a few pixels.
    await settled(B);
    const headingAt = await top(heading);
    // Their own username is said to be theirs (ADR 0106).
    await B.getByLabel("Add a friend by username").fill(
      `@${t.b.user.username}`,
    );
    await B.getByRole("button", { name: "Send request" }).click();
    await B.getByRole("alert")
      .filter({ hasText: "That is your own username." })
      .waitFor({ timeout: 5_000 });
    await B.getByLabel("Add a friend by username").fill(username);
    await B.getByRole("button", { name: "Send request" }).click();
    await B.getByRole("status")
      .filter({ hasText: `Request sent to @${username}.` })
      .waitFor({ timeout: 10_000 });
    // ...and the page lists it.
    await B.getByRole("list", { name: "Your requests" })
      .getByRole("listitem")
      .filter({ hasText: `@${username}` })
      .waitFor({ timeout: 10_000 });
    t.expect(true, "the request sent is listed under Your requests");
    t.expect(
      (await top(heading)) === headingAt,
      `the line under the form did not move (${headingAt})`,
    );

    // A, elsewhere in the app: Home counts it, live.
    await rail
      .getByRole("link", { name: `Home, ${before + 1} unread` })
      .waitFor({ timeout: 10_000 });
    await A.goto(`${APP}/friends`);
    await A.getByRole("link", { name: "Friends, 1 friend request" }).waitFor({
      timeout: 10_000,
    });

    // Accepting clears both.
    const incoming = A.getByRole("list", { name: "Requests to you" });
    await incoming
      .getByRole("listitem")
      .filter({ hasText: t.b.user.username })
      .getByRole("button", { name: "Accept" })
      .click();
    await A.getByRole("link", { name: "Friends", exact: true }).waitFor({
      timeout: 10_000,
    });
    await t.until(
      async () => (await homeCount()) === before,
      `Home's count is back at ${before}`,
    );
  },
};
