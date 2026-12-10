// SPDX-License-Identifier: AGPL-3.0-only
// Home is Catch up (ADR 0056): what came while the user was elsewhere, a card
// per place with its newest message opened on the device, Open and Mark
// read; a mention comes first; friends talking in voice with Join; events
// starting soon, and all of them under Events in the header. The friends
// page has its own place.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "catch up",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E catch ${Date.now() % 100000}`);
    const title = `E2E quiz ${Date.now() % 100000}`;
    const { event } = await call(`/api/communities/${c.id}/events`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {
        title,
        channel_id: c.voice.id,
        starts_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
      },
    });

    // B writes while A is on Home.
    await A.goto(`${APP}/`);
    await A.getByRole("heading", { name: /^Welcome back, / }).waitFor({ timeout: 10_000 });
    await B.goto(APP + t.channelUrl(c));
    const plain = `see you at nine ${Date.now() % 100000}`;
    await say(B, plain);
    const list = A.getByRole("list", { name: "What is new" });
    const general = list.getByRole("listitem").filter({ hasText: `# ${c.text.name}` }).filter({
      hasText: c.name,
    });
    // The newest message, opened on A's device.
    await general.getByText(plain).waitFor({ timeout: 15_000 });
    t.expect(true, "the card shows the newest message");

    // A mention comes first.
    const username = (await call("/api/me", { cookie: t.a.cookie })).user.username;
    await say(B, `@${username} can you lead?`);
    await list
      .getByRole("listitem")
      .first()
      .filter({ hasText: "Mention" })
      .waitFor({ timeout: 15_000 });
    t.expect(true, "the mention is on top");
    await A.screenshot({ path: `${t.results}/catch-up-A.png` });

    // Mark read: the card goes.
    const mentioned = list.getByRole("listitem").first();
    await mentioned
      .getByRole("button", { name: `Mark # ${c.text.name} read` })
      .click();
    await list
      .getByRole("listitem")
      .filter({ hasText: c.name })
      .filter({ hasText: `# ${c.text.name}` })
      .waitFor({ state: "detached", timeout: 10_000 });
    t.expect(true, "marking it read takes it away");

    // Events: soon in the feed (with the Events filter) and in the header.
    await A.getByRole("button", { name: "Upcoming events" }).click();
    await A.getByRole("dialog", { name: "Upcoming events" })
      .getByText(title)
      .waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");
    await A.getByRole("group", { name: "Show" }).getByRole("button", { name: "Events" }).click();
    await list.getByText(title).waitFor({ timeout: 10_000 });
    await A.getByRole("group", { name: "Show" }).getByRole("button", { name: "All" }).click();

    // B talks in voice: A joins from Home and stays there.
    await joinVoice(t, B, c);
    const room = list.getByRole("listitem").filter({ hasText: c.voice.name }).filter({
      hasText: "talking",
    });
    await room.waitFor({ timeout: 15_000 });
    await room.getByRole("button", { name: "Join" }).click();
    await A.getByRole("button", { name: /^Voice connected:/ }).waitFor({ timeout: 20_000 });
    t.expect(new URL(A.url()).pathname === "/", "A stays on Home");
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();

    // The friends page, on its own.
    await A.getByRole("navigation", { name: "Home" })
      .getByRole("link", { name: /^Friends/ })
      .click();
    await A.getByRole("tablist", { name: "Friends" }).waitFor({ timeout: 10_000 });
    t.expect(new URL(A.url()).pathname === "/friends", "Friends has its own page");

    await call(`/api/events/${event.id}`, { method: "DELETE", cookie: t.a.cookie });
  },
};
