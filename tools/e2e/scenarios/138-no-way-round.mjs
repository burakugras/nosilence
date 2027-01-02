// SPDX-License-Identifier: AGPL-3.0-only
// Ways round a rule (ADR 0213): taking a message back does not end slow
// mode's wait, and leaving first does not keep anyone from being banned.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { messageAction, say } from "../lib/ui.mjs";

export default {
  name: "no way round",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E round ${Date.now().toString(36)}`,
    );
    await call(`/api/channels/${c.text.id}/slow-mode`, {
      method: "PUT",
      cookie: t.a.cookie,
      body: { seconds: 300 },
    });
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const list = (p) => p.getByRole("list", { name: "Messages" });
    const row = (p, text) => list(p).locator("li", { hasText: text });

    // Written, taken back, and the app opened anew: the wait is still there.
    await say(B, "first try");
    await row(A, "first try").waitFor({ timeout: 10_000 });
    await messageAction(row(B, "first try"), "Delete message");
    await B.getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();
    await row(A, "first try").waitFor({ state: "detached", timeout: 10_000 });
    await B.reload();
    const box = B.getByRole("textbox", { name: /^Message / });
    await box.fill("second try");
    await box.press("Enter");
    await B.getByText(/^Slow mode: you can send .* in /).waitFor({
      timeout: 10_000,
    });
    t.expect(
      (await row(A, "second try").count()) === 0,
      "a message taken back does not give the turn back",
    );
    await box.fill("");

    // Without it, B writes, and leaves before anyone can act.
    await call(`/api/channels/${c.text.id}/slow-mode`, {
      method: "PUT",
      cookie: t.a.cookie,
      body: { seconds: 0 },
    });
    await B.reload();
    await say(B, "spam and gone");
    await row(A, "spam and gone").waitFor({ timeout: 10_000 });
    await call(`/api/communities/${c.id}/membership`, {
      method: "DELETE",
      cookie: t.b.cookie,
      body: {},
    });
    await A.getByRole("complementary", { name: "Members" })
      .getByRole("button", { name: /^E2E B\b/ })
      .waitFor({ state: "detached", timeout: 10_000 });

    // Their message still opens their card, and the card still bans.
    const name = row(A, "spam and gone")
      .getByRole("button", { name: "E2E B", exact: true })
      .first();
    await name.click();
    await A.getByRole("dialog", { name: "E2E B" })
      .getByRole("button", { name: "Ban…" })
      .click();
    const ban = A.getByRole("dialog", { name: "Ban E2E B" });
    const [at, asked] = [await name.boundingBox(), await ban.boundingBox()];
    t.expect(
      Math.abs(asked.x - at.x) < 20,
      `the ban opens by the name (${Math.round(at.x)}, ${Math.round(asked.x)})`,
    );
    await ban.getByLabel("Delete their messages").selectOption("1h");
    await ban.getByRole("button", { name: "Ban" }).click();
    await row(A, "spam and gone").waitFor({
      state: "detached",
      timeout: 10_000,
    });
    const { bans } = await call(`/api/communities/${c.id}/bans`, {
      cookie: t.a.cookie,
    });
    t.expect(
      bans.length === 1 && bans[0].user.id === t.b.user.id,
      "someone who left first is banned, with their messages",
    );
  },
};
