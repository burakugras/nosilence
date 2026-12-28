// SPDX-License-Identifier: AGPL-3.0-only
// Reminders (ADR 0120): B asks to be reminded of A's message in an hour; the
// message shows a clock with the time, "Remind me" says when and takes it
// off. A reminder that falls due comes into B's inbox, under Reminders, and
// opens the message.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { messageAction, say } from "../lib/ui.mjs";

export default {
  name: "reminders",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E reminders ${Date.now().toString(36)}`,
    );
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    const text = `pay the server ${Date.now().toString(36)}`;
    const id = await say(A, text);
    const row = B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: text })
      .last();
    await row.waitFor({ timeout: 10_000 });

    // In an hour, from the ready times.
    await messageAction(row, "Remind me");
    const remind = B.getByRole("dialog", { name: "Remind me" });
    await remind.getByRole("button", { name: /^In 1 hour/ }).click();
    await B.getByText(/^Reminder set for /).waitFor({ timeout: 10_000 });
    const mark = row.getByRole("img", { name: /^Reminder / });
    await mark.waitFor({ timeout: 10_000 });

    // Not due yet, it waits in the inbox under "Coming up" (ADR 0152).
    await B.getByRole("button", { name: /^Inbox/ })
      .first()
      .click();
    const panel = B.getByRole("complementary", { name: "Inbox" });
    await panel.getByRole("button", { name: "Reminders", exact: true }).click();
    await panel
      .getByRole("region", { name: "Coming up" })
      .locator(".inbox-item", { hasText: text })
      .waitFor({ timeout: 10_000 });
    await B.getByRole("button", { name: "Close the inbox" }).click();

    // Open again: it says when, and takes it off.
    await messageAction(row, "Change reminder");
    await remind.getByText(/^Reminder /).waitFor();
    // The mark goes before the server knows: a late delete would take the next
    // reminder off this message too.
    await Promise.all([
      B.waitForResponse(
        (r) =>
          r.url().endsWith("/api/reminders") &&
          r.request().method() === "DELETE",
      ),
      remind.getByRole("button", { name: "Cancel reminder" }).click(),
    ]);
    await mark.waitFor({ state: "detached", timeout: 10_000 });

    // One a few seconds ahead falls due (the server looks every 15 s); B
    // looked at the inbox just before, so the badge is the reminder's.
    await B.goto(`${APP}/`);
    await call("/api/inbox/seen", { method: "POST", cookie: t.b.cookie });
    await B.getByRole("button", { name: "Inbox", exact: true }).waitFor({
      timeout: 10_000,
    });
    await call("/api/reminders", {
      method: "PUT",
      cookie: t.b.cookie,
      body: {
        kind: "channel",
        id,
        at: new Date(Date.now() + 2_000).toISOString(),
      },
    });
    const inboxButton = B.getByRole("button", { name: /^Inbox/ }).first();
    await B.getByRole("button", { name: /^Inbox, \d+ new/ }).waitFor({
      timeout: 40_000,
    });
    await inboxButton.click();
    const inbox = B.getByRole("complementary", { name: "Inbox" });
    await inbox.getByRole("button", { name: "Reminders", exact: true }).click();
    const item = inbox.locator(".inbox-item", { hasText: text }).first();
    await item.waitFor({ timeout: 10_000 });
    t.expect(
      (await item
        .locator(".inbox-why.reminder")
        .getByText("Reminder")
        .count()) === 1,
      "the inbox says it is a reminder",
    );
    await item.getByRole("button").click();
    await B.waitForURL(new RegExp(`/c/${c.id}/`), { timeout: 10_000 });
    t.expect(
      (await B.getByRole("img", { name: /^Reminder / }).count()) === 0,
      "a reminder that fired no longer marks the message",
    );
  },
};
