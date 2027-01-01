// SPDX-License-Identifier: AGPL-3.0-only
// What was decided holds by every way round it (ADR 0212): an account made
// with someone's address is not opened by their click alone; an announcement
// channel and a block also stop old messages from being rewritten; and a
// block during a call takes the one who blocks out of it.
import { randomBytes } from "node:crypto";
import {
  APP,
  PHOENIX,
  api,
  call,
  directConversation,
  freshAccount,
  freshCommunity,
  loginKey,
} from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { messageAction, say } from "../lib/ui.mjs";

const mails = async () =>
  (await (await fetch(`${PHOENIX}/dev/mailbox/json`)).json()).data;

async function confirmationLink(email) {
  for (let i = 0; i < 50; i++) {
    const mail = (await mails()).find((m) =>
      JSON.stringify(m.to).includes(email),
    );
    if (mail) return /token=([\w-]+)/.exec(mail.text_body)[1];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no confirmation email for ${email}`);
}

async function signUp(t, browser, errors) {
  const email = `e2e-holds-${Date.now().toString(36)}@example.com`;
  const password = "what its maker chose";
  const key_salt = randomBytes(16).toString("base64");
  const key = loginKey(password, key_salt);
  await call("/api/accounts", {
    method: "POST",
    body: {
      email,
      password: key,
      key_salt,
      display_name: "E2E Holds",
      age_confirmed: true,
    },
  });
  const link = `${APP}/confirm?token=${await confirmationLink(email)}`;
  const signIn = () =>
    api("/api/session", { method: "POST", body: { email, password: key } });

  const ctx = await browser.newContext({ locale: "en-US" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`confirm: ${e.message}`));
  await page.goto(link);
  await page.getByText(email).waitFor({ timeout: 15_000 });
  t.expect(
    (await signIn()).status === 403,
    "opening the link alone leaves the account closed",
  );
  const field = page.getByLabel("Password", { exact: true });
  const send = page.getByRole("button", { name: "Confirm and sign in" });
  await field.fill("a guess of the owner");
  await send.click();
  await page
    .getByText("This is not the password chosen at sign-up.")
    .waitFor({ timeout: 15_000 });
  await field.fill(password);
  await send.click();
  await page
    .getByRole("heading", { name: "Choose a username" })
    .waitFor({ timeout: 20_000 });
  t.expect(true, "the password confirms it and signs in at once");

  const late = await ctx.newPage();
  await late.goto(link);
  await late
    .getByText("This link is invalid or has expired.")
    .waitFor({ timeout: 15_000 });
  t.expect(true, "the link works once");
  await ctx.close();
}

export default {
  name: "still holds",
  async run(t) {
    const errors = [];
    const browser = t.A.context().browser();
    const [a, b] = await Promise.all(
      ["holdsa", "holdsb"].map((k) => freshAccount(k)),
    );
    const [[A, B]] = await Promise.all([
      Promise.all([a, b].map((who) => signedInPage(browser, who, errors))),
      signUp(t, browser, errors),
    ]);
    const row = (page, text) =>
      page
        .getByRole("list", { name: "Messages" })
        .locator("li[data-message-id]", { hasText: text });
    const canEdit = async (text) => {
      await row(B, text).hover();
      await row(B, text)
        .getByRole("button", { name: "Delete message" })
        .waitFor();
      return (
        (await row(B, text)
          .getByRole("button", { name: "Edit message" })
          .count()) > 0
      );
    };

    // An announcement channel: what B wrote before stays as it was.
    const c = await freshCommunity(a, b, "Holding Club");
    await B.goto(APP + t.channelUrl(c));
    await say(B, "before the news");
    t.expect(await canEdit("before the news"), "B may edit while B may write");
    // The editor is open when the channel changes: the server has the last word.
    await messageAction(row(B, "before the news"), "Edit message");
    const editor = B.getByRole("textbox", { name: "Edit message" });
    await editor.fill("slipped in");
    await call(`/api/channels/${c.text.id}/announcement`, {
      method: "PUT",
      cookie: a.cookie,
      body: { on: true },
    });
    await B.locator(".composer-closed").waitFor({ timeout: 10_000 });
    if (await editor.count()) {
      await editor.press("Enter");
      await B.waitForTimeout(800);
    }
    await B.reload();
    await row(B, "before the news").waitFor({ timeout: 15_000 });
    t.expect(
      (await row(B, "slipped in").count()) === 0,
      "no new words come in by an edit",
    );
    t.expect(
      !(await canEdit("before the news")),
      "and B is not offered to edit there",
    );

    // A call between the two; A blocks B while they talk.
    const dm = await directConversation(a, b);
    await Promise.all([A, B].map((p) => p.goto(`${APP}/messages/${dm}`)));
    await say(B, "before the block");
    const scene = (page) => page.getByRole("region", { name: "The call" });
    await A.getByRole("button", { name: "Start a call" }).click();
    await B.getByRole("alertdialog", { name: /^Call from/ })
      .getByRole("button", { name: "Accept" })
      .click({ timeout: 20_000 });
    await Promise.all(
      [A, B].map((p) =>
        scene(p).getByText("2 people in the call").waitFor({ timeout: 20_000 }),
      ),
    );
    await call(`/api/blocks/${b.user.id}`, {
      method: "POST",
      cookie: a.cookie,
    });
    await scene(B)
      .getByText("1 person in the call")
      .waitFor({ timeout: 10_000 });
    t.expect(true, "B sees A gone, as when someone hangs up");
    // No panel left behind to close, and no call offered to join.
    const left = async () =>
      (await A.getByRole("region", { name: "Voice call" }).count()) +
      (await scene(A).count());
    await t.until(async () => (await left()) === 0, "A is out of the call");
    await scene(B).getByRole("button", { name: "Leave the call" }).click();
    await B.reload();
    await row(B, "before the block").waitFor({ timeout: 15_000 });
    t.expect(
      !(await canEdit("before the block")),
      "past a block, old words cannot be changed",
    );
    t.expect(errors.length === 0, `no page errors (${errors})`);
    for (const p of [A, B]) await p.context().close();
  },
};
