// SPDX-License-Identifier: AGPL-3.0-only
// A moderator times a member out (reading only), lifts it, then bans them with
// their recent messages; the ban keeps them out until it is lifted (ADR 0034).
import { confirmIn } from "../lib/confirm.mjs";
import { APP, api, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "moderation",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E mod ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const spam = `spam ${Date.now().toString(36)}`;
    await say(B, spam);
    const messagesA = A.getByRole("list", { name: "Messages" });
    await messagesA.locator("li", { hasText: spam }).waitFor({ timeout: 10_000 });

    // A opens B's card and times them out for five minutes.
    const card = async () => {
      await A.getByRole("complementary", { name: "Members" })
        .getByRole("button", { name: /^E2E B\b/ })
        .click();
      return A.getByRole("dialog", { name: "E2E B" });
    };
    await (await card()).getByRole("button", { name: "Time out…" }).click();
    const timeout = A.getByRole("dialog", { name: "Time out E2E B" });
    await timeout.getByLabel("For how long").selectOption("300");
    await timeout.getByLabel(/^Reason/).fill("cool down");
    await timeout.getByRole("button", { name: "Time out" }).click();

    // B, live: reading only. The message box gives way to a note; voice refuses.
    await B.getByRole("note")
      .filter({ hasText: /^You are timed out until (today|tomorrow) \d\d:\d\d\./ })
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await B.getByRole("textbox", { name: /^Message / }).count()) === 0,
      "no message box while timed out",
    );
    const voice = await api(`/api/channels/${c.voice.id}/voice-token`, {
      method: "POST",
      cookie: t.b.cookie,
    });
    t.expect(voice.status === 403, `voice is refused (${voice.status})`);
    const sent = await api(`/api/channels/${c.text.id}/messages`, {
      method: "POST",
      cookie: t.b.cookie,
      body: { ciphertext: "eA==", key_version: 1 },
    });
    t.expect(sent.status === 403 && !!sent.json.timed_out_until, `writing is refused (${sent.status})`);
    // A sees the clock next to B.
    await A.getByRole("complementary", { name: "Members" })
      .getByRole("button", { name: /^E2E B\b/ })
      .getByText("Timed out")
      .waitFor({ timeout: 10_000 });

    // Lifted early: B can write again, at once.
    await (await card()).getByRole("button", { name: "Remove timeout" }).click();
    await B.getByRole("textbox", { name: /^Message / }).waitFor({ timeout: 10_000 });

    // Banned, with the last hour's messages: they go from A's page too.
    await (await card()).getByRole("button", { name: "Ban…" }).click();
    const ban = A.getByRole("dialog", { name: "Ban E2E B" });
    await ban.getByLabel("Delete their messages").selectOption("1h");
    await ban.getByRole("button", { name: "Ban" }).click();
    await messagesA.locator("li", { hasText: spam }).waitFor({ state: "detached", timeout: 10_000 });

    // B's page says so at once, and the community leaves B's list (ADR 0105).
    await B.getByRole("heading", { name: `You are no longer in ${c.name}` }).waitFor({
      timeout: 10_000,
    });
    await B.getByRole("navigation", { name: "Communities" })
      .getByText(c.name, { exact: true })
      .waitFor({ state: "detached", timeout: 5_000 });
    t.expect(true, "the banned member is told, and the community leaves their list");

    // B is out, and an invite does not bring them back.
    const invite = await call(`/api/communities/${c.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    const token = new URL(invite.url).searchParams.get("token");
    const back = await api("/api/invites/accept", {
      method: "POST",
      cookie: t.b.cookie,
      body: { token },
    });
    t.expect(back.status === 403, `the invite is refused (${back.status})`);

    // Community settings: the ban, lifted; the log tells what happened.
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings.getByRole("button", { name: "Moderation log" }).click();
    const log = settings.getByRole("list", { name: "Moderation log" });
    await log.waitFor({ timeout: 10_000 });
    for (const line of [
      "E2E A banned E2E B",
      "E2E A removed the timeout of E2E B",
      "E2E A timed out E2E B",
    ])
      await log.getByText(new RegExp(`^${line}`)).waitFor();
    t.expect(
      (await log.textContent()).includes("cool down"),
      "the reason is in the log",
    );

    await settings.getByRole("button", { name: "Bans", exact: true }).click();
    await settings
      .getByRole("list", { name: "Bans" })
      .getByRole("button", { name: "Unban" })
      .click();
    await confirmIn(A, "Unban");
    await settings.getByText("E2E B is unbanned.").waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");
    const again = await api("/api/invites/accept", {
      method: "POST",
      cookie: t.b.cookie,
      body: { token },
    });
    t.expect(again.status === 200, `unbanned, the invite works (${again.status})`);
  },
};
