// SPDX-License-Identifier: AGPL-3.0-only
// Automatic moderation (ADR 0053, part 2). A (the owner) sets a word filter;
// B's app keeps back a message with a listed word. A message that gets through
// anyway (sent past the composer, like a changed app) is hidden in A's app
// and reported by it. Then slow mode: B waits between messages, the server
// holds to it too, and A (the owner) does not wait. Both are in the log.
import { APP, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

/** Sends from the page's own app code, past the composer and its checks. */
const sendPastComposer = (page, cid, chid, text) =>
  page.evaluate(
    async ({ cid, chid, text }) => {
      const sealed = await import("/src/keys/sealedMessages.ts");
      try {
        const m = await sealed.channelApi(cid, chid).send(chid, text, {});
        return { id: m.id };
      } catch (e) {
        return { error: e.code ?? e.message };
      }
    },
    { cid, chid, text },
  );

export default {
  name: "automod",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E automod ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // A: Community settings → Auto moderation → the word filter.
    const openSettings = async () => {
      await A.locator(".community-header .community-name").click();
      await A.getByRole("dialog", { name: `${c.name} menu` })
        .getByRole("button", { name: "Community settings" })
        .click();
      const settings = A.getByRole("dialog", { name: c.name });
      await settings.getByRole("button", { name: "Auto moderation" }).click();
      return settings;
    };
    let settings = await openSettings();
    await settings.getByLabel("Words and phrases").fill("spam*\nfree money");
    await settings.getByRole("button", { name: "Save" }).click();
    await settings.getByText("Saved. 2 entries in the filter.").waitFor();
    await A.screenshot({ path: `${t.results}/automod-settings.png` });
    await A.keyboard.press("Escape");

    // B's app keeps back a message with a listed word, and says which.
    const box = B.getByRole("textbox", { name: /^Message / });
    await box.fill("Get FREE money from my spammers");
    await box.press("Enter");
    await B.getByRole("alert")
      .filter({ hasText: /is not allowed in this community/ })
      .waitFor({ timeout: 10_000 });
    t.expect((await box.inputValue()).includes("spammers"), "the text stays to be changed");
    await B.screenshot({ path: `${t.results}/automod-blocked.png` });
    await box.fill("");

    // One gets through anyway: A's app hides it and reports it.
    const word = `spamming${Date.now().toString(36)}`;
    const sent = await sendPastComposer(B, c.id, c.text.id, `look ${word}`);
    t.expect(!!sent.id, `the message went past the composer: ${JSON.stringify(sent)}`);
    const row = A.locator(`li[data-message-id="${sent.id}"]`);
    await row
      .getByText("Hidden by this community's word filter.")
      .waitFor({ timeout: 10_000 });
    t.expect((await row.getByText(word).count()) === 0, "the word is not shown");
    await A.locator(".community-header .report-badge", { hasText: "1" }).waitFor({
      timeout: 10_000,
    });
    await A.screenshot({ path: `${t.results}/automod-hidden.png` });
    await row.getByRole("button", { name: "Show" }).click();
    await row.getByText(`look ${word}`).waitFor();

    settings = await openSettings();
    await settings.getByRole("button", { name: /^Reports/ }).click();
    const card = settings
      .getByRole("list", { name: "Reports" })
      .locator(".report-card")
      .filter({ hasText: "Word filter" });
    await card.getByText(`look ${word}`).waitFor({ timeout: 10_000 });
    t.expect(
      (await card.textContent()).includes("Caught by E2E A's app"),
      "the report says the filter caught it",
    );

    // Slow mode on the text channel: thirty seconds.
    await settings.getByRole("button", { name: "Auto moderation" }).click();
    // By its id: the voice channel has the same name.
    await settings.locator(`#slow-mode-${c.text.id}`).selectOption("30");
    await A.screenshot({ path: `${t.results}/automod-slow-settings.png` });
    await A.keyboard.press("Escape");

    // B waits between messages; the server holds to it too. (B's message that
    // got through may be recent enough already: the server's count then.)
    await B.getByText("Slow mode: one message every 30 seconds").waitFor({ timeout: 10_000 });
    await box.fill("first under slow mode");
    await box.press("Enter");
    await B.getByText(/^Slow mode: you can send again in \d+ seconds?$/).waitFor();
    t.expect((await B.getByRole("alert").count()) === 0, "slow mode is not an error");
    t.expect(
      await B.getByRole("button", { name: "Send", exact: true }).isDisabled(),
      "sending waits in slow mode",
    );
    await B.screenshot({ path: `${t.results}/automod-slow.png` });
    const refused = await sendPastComposer(B, c.id, c.text.id, "too soon");
    t.expect(refused.error === "slow_mode", `the server refuses: ${JSON.stringify(refused)}`);

    // The owner does not wait.
    await say(A, "owner one");
    await say(A, "owner two");
    t.expect(
      (await A.getByText(/^Slow mode:/).count()) === 0,
      "moderators see no slow mode",
    );

    // The log.
    settings = await openSettings();
    await settings.getByRole("button", { name: "Moderation log", exact: true }).click();
    const log = settings.getByRole("list", { name: "Moderation log" });
    await log.getByText(`E2E A set slow mode in ${c.text.name} to 30 seconds`).waitFor();
    await log.getByText("E2E A changed the word filter").waitFor();
    await A.keyboard.press("Escape");
  },
};
