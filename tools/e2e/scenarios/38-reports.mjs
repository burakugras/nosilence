// SPDX-License-Identifier: AGPL-3.0-only
// Reports (ADR 0053): C posts spam; B reports the message, and C as a member.
// A (the owner) sees the count by the community's name and in its menu, opens
// Reports, reads the reported message (opened from its sealed copy on A's
// device), deletes it (B sees it go), closes the member report, and finds both
// under Closed and in the moderation log.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, account, call } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { messageAction, say } from "../lib/ui.mjs";

export default {
  name: "reports",
  async run(t) {
    const { A, B } = t;
    const c = t.community;
    const word = `watches${Date.now().toString(36)}`;

    // C signs in (that sets its cookie), joins and posts spam.
    const cAccount = await account("c");
    const errors = [];
    const C = await signedInPage(A.context().browser(), cAccount, errors);
    const invite = await call(`/api/communities/${c.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    await call("/api/invites/accept", {
      method: "POST",
      cookie: cAccount.cookie,
      body: { token: new URL(invite.url).searchParams.get("token") },
    });
    try {
      await C.goto(APP + t.channelUrl());
      const spamId = await say(C, `Cheap ${word} here, click now`);

      // B reports the message.
      await B.goto(APP + t.channelUrl());
      const spam = B.locator(`li[data-message-id="${spamId}"]`);
      await spam.waitFor({ timeout: 15_000 });
      await messageAction(spam, "Report message");
      const dialog = B.getByRole("dialog", { name: "Report message" });
      await dialog.locator(".level-card", { hasText: "Spam" }).click();
      await dialog.getByLabel(/Note for the moderators/).fill("Selling things");
      await B.screenshot({ path: `${t.results}/reports-dialog.png` });
      await dialog.getByRole("button", { name: "Send report" }).click();
      await dialog.getByText("Thanks for telling us.").waitFor();
      await dialog.getByRole("button", { name: "Done" }).click();
      t.expect(
        (await B.locator(".report-badge").count()) === 0,
        "members see no report count",
      );

      // Once is enough.
      await messageAction(spam, "Report message");
      await dialog.locator(".level-card", { hasText: "Hate" }).click();
      await dialog.getByRole("button", { name: "Send report" }).click();
      await dialog.getByText("You have already reported this.").waitFor();
      await dialog.getByRole("button", { name: "Cancel" }).click();

      // B reports C as a member, from C's card.
      await B.getByRole("complementary", { name: "Members" })
        .getByRole("button", { name: /^E2E C\b/ })
        .click();
      await B.getByRole("button", { name: "Report…" }).click();
      const memberDialog = B.getByRole("dialog", { name: "Report member" });
      await memberDialog.locator(".level-card", { hasText: "Harassment" }).click();
      await memberDialog.getByRole("button", { name: "Send report" }).click();
      await memberDialog.getByText("Thanks for telling us.").waitFor();
      await memberDialog.getByRole("button", { name: "Done" }).click();

      // A sees two waiting, by the name and in the menu.
      await A.goto(APP + t.channelUrl());
      await A.locator(".community-header .report-badge", { hasText: "2" }).waitFor({
        timeout: 10_000,
      });
      await A.locator(".community-header .community-name").click();
      await A.getByRole("dialog", { name: `${c.name} menu` })
        .getByRole("button", { name: /Reports/ })
        .click();
      const settings = A.getByRole("dialog", { name: c.name });
      const list = settings.getByRole("list", { name: "Reports" });
      const messageCard = list
        .locator(".report-card")
        .filter({ hasText: "Message by E2E C" });
      // The message, opened from the sealed copy on A's device.
      await messageCard.getByText(`Cheap ${word} here, click now`).waitFor({
        timeout: 10_000,
      });
      t.expect(
        (await messageCard.textContent()).includes("Selling things"),
        "the note shows with the report",
      );
      t.expect(
        (await messageCard.textContent()).includes("E2E B"),
        "moderators see who reported",
      );
      await A.screenshot({ path: `${t.results}/reports-box.png` });

      // Delete the message: gone for B too; the report closes.
      await messageCard.getByRole("button", { name: "Delete message" }).click();
      await confirmIn(A, "Delete message");
      await settings
        .getByText("Message deleted. The reporters are told it was reviewed.")
        .waitFor();
      await spam.waitFor({ state: "detached", timeout: 10_000 });

      // Close the member report.
      const memberCard = list.locator(".report-card").filter({ hasText: "Member" });
      await memberCard.getByRole("button", { name: "Close" }).click();
      await settings.getByText("Nothing waiting.").waitFor();
      t.expect(
        (await A.locator(".community-header .report-badge").count()) === 0,
        "the count goes when nothing waits",
      );

      // Both under Closed, the sealed copy still readable.
      await settings.locator(".report-tabs label", { hasText: "Closed" }).click();
      await list.locator(".report-card").first().waitFor();
      const closed = await list.textContent();
      t.expect(
        closed.includes("Message deleted by E2E A") && closed.includes("Closed by E2E A"),
        "closed reports say how and by whom",
      );
      await list.getByText(`Cheap ${word} here, click now`).waitFor();
      await A.screenshot({ path: `${t.results}/reports-closed.png` });

      // And the log.
      await settings.getByRole("button", { name: "Moderation log", exact: true }).click();
      await settings
        .getByText(/E2E A reviewed a report about E2E C.*: message deleted/)
        .waitFor();
      await A.keyboard.press("Escape");
      t.expect(errors.length === 0, `C's page errors: ${errors.join(" | ")}`);
    } finally {
      await C.context().close();
      await call(`/api/communities/${c.id}/members/${cAccount.user.id}`, {
        method: "DELETE",
        cookie: t.a.cookie,
      }).catch(() => undefined);
    }
  },
};
