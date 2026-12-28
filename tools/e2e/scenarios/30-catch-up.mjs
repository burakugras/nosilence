// SPDX-License-Identifier: AGPL-3.0-only
// Home (ADR 0056, 0168): what came while the user was elsewhere, a row per
// place with its newest message opened on the device, Open and Mark read; a
// mention comes first; the voice rooms on top, with friends in them and Join;
// events (live: made while Home is open) and friends around on the side. The
// friends page has its own place.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "catch up",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E catch ${Date.now() % 100000}`,
    );
    const title = `E2E quiz ${Date.now() % 100000}`;

    // B writes while A is on Home.
    await A.goto(`${APP}/`);
    await A.getByRole("heading", { name: /^Welcome back, / }).waitFor({
      timeout: 10_000,
    });
    // An event made now shows on the open page, without a reload.
    const { event } = await call(`/api/communities/${c.id}/events`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {
        title,
        channel_id: c.voice.id,
        starts_at: new Date(Date.now() + 26 * 3600_000).toISOString(),
      },
    });
    await B.goto(APP + t.channelUrl(c));
    const plain = `see you at nine ${Date.now() % 100000}`;
    await say(B, plain);
    const list = A.getByRole("list", { name: "What is new" });
    const general = list
      .getByRole("listitem")
      .filter({ hasText: `# ${c.text.name}` })
      .filter({
        hasText: c.name,
      });
    // The newest message, opened on A's device.
    await general.getByText(plain).waitFor({ timeout: 15_000 });
    t.expect(true, "the card shows the newest message");

    // A mention comes first.
    const username = (await call("/api/me", { cookie: t.a.cookie })).user
      .username;
    await say(B, `@${username} can you lead?`);
    await list
      .getByRole("listitem")
      .first()
      .filter({ hasText: ", Mention" })
      .waitFor({ timeout: 15_000 });
    t.expect(true, "the mention is on top");
    await A.screenshot({ path: `${t.results}/catch-up-A.png` });

    // Mark read: the row goes. Its buttons come with the pointer.
    const mentioned = list.getByRole("listitem").first();
    await mentioned.hover();
    await mentioned
      .getByRole("button", { name: `Mark # ${c.text.name} read` })
      .click();
    await list
      .getByRole("listitem")
      .filter({ hasText: c.name })
      .filter({ hasText: `# ${c.text.name}` })
      .waitFor({ state: "detached", timeout: 10_000 });
    t.expect(true, "marking it read takes it away");

    // Events: beside what is new, with a star for interest, and in the header.
    const coming = A.getByRole("region", { name: "Upcoming events" });
    const planned = coming.getByRole("listitem").filter({ hasText: title });
    await planned.waitFor({ timeout: 10_000 });
    t.expect(true, "a new event shows on Home at once");
    const star = planned.getByRole("button", { name: /^I'm interested/ });
    await star.click();
    await t.until(
      async () => (await star.getAttribute("aria-pressed")) === "true",
      "the star says the user is interested",
    );
    await A.getByRole("button", { name: "Upcoming events" }).click();
    await A.getByRole("dialog", { name: "Upcoming events" })
      .getByText(title)
      .waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");

    // B talks in voice: A joins from Home and stays there.
    await joinVoice(t, B, c);
    const room = A.getByRole("list", { name: "Voice rooms" })
      .getByRole("listitem")
      .filter({ hasText: c.name })
      .filter({ hasText: "1 person talking" });
    await room.waitFor({ timeout: 15_000 });
    t.expect(
      (await room.textContent()).includes(t.b.user.display_name),
      "the room shows B in it",
    );
    // Who is in a room is not listed again beside it.
    await t.until(
      async () =>
        (await A.locator(".catch-up-friends li", {
          hasText: t.b.user.display_name,
        }).count()) === 0,
      "B is not among those around as well",
    );
    await A.screenshot({ path: `${t.results}/catch-up-activity-A.png` });
    await room.getByRole("button", { name: "Join" }).click();
    await A.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    t.expect(new URL(A.url()).pathname === "/", "A stays on Home");
    await A.getByRole("button", { name: "Leave call" }).click();

    // The friends page, on its own.
    await A.getByRole("navigation", { name: "Home" })
      .getByRole("link", { name: /^Friends/ })
      .click();
    await A.getByRole("searchbox", { name: "Search your friends" }).waitFor({
      timeout: 10_000,
    });
    t.expect(
      new URL(A.url()).pathname === "/friends",
      "Friends has its own page",
    );
    // B, still talking, is on a card of those around, with the room and Join.
    const friend = A.getByRole("list", { name: "Around now" })
      .getByRole("listitem")
      .filter({ hasText: t.b.user.display_name });
    await friend
      .getByRole("link", { name: `${c.voice.name} · ${c.name}` })
      .waitFor({ timeout: 10_000 });
    await friend.getByRole("button", { name: "Join" }).click();
    await A.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    t.expect(true, "A joins B's room from the friends page");
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();

    await call(`/api/events/${event.id}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
  },
};
