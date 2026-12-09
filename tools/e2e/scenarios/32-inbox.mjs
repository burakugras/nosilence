// SPDX-License-Identifier: AGPL-3.0-only
// The inbox (ADR 0049): B is on Home; in a channel A answers B's message and
// names B. B's inbox button counts both, live; opening it clears the count and
// lists them (the reply quoting B's message), filters work, and a click opens
// the message in its channel.
import { APP, call } from "../lib/api.mjs";

export default {
  name: "inbox",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now() % 100000;
    const { username } = (await call("/api/me", { cookie: t.b.cookie })).user;
    const messages = (page) =>
      page.getByRole("list", { name: "Messages" }).first();

    // B asks something, then goes Home and looks at the inbox (count 0).
    await B.goto(APP + t.channelUrl());
    const question = `b question ${tag}`;
    const composer = B.getByRole("textbox", { name: /^Message / });
    await composer.fill(question);
    await composer.press("Enter");
    await A.goto(APP + t.channelUrl());
    const onA = messages(A).locator("li", { hasText: question });
    await onA.waitFor({ timeout: 10_000 });

    await B.goto(`${APP}/`);
    const button = B.getByRole("button", { name: /^Inbox/ });
    await button.click();
    await B.getByRole("complementary", { name: "Inbox" }).waitFor();
    await button.click();
    await B.getByRole("button", { name: "Inbox", exact: true }).waitFor({
      timeout: 10_000,
    });

    // A answers B and names B.
    await onA.hover();
    await onA.getByRole("button", { name: "Reply" }).click();
    const aComposer = A.getByRole("textbox", { name: /^Message / });
    await aComposer.fill(`answer ${tag}`);
    await aComposer.press("Enter");
    await messages(A)
      .locator("li.has-reply", { hasText: `answer ${tag}` })
      .waitFor();
    await aComposer.fill(`@${username} look at this ${tag}`);
    await aComposer.press("Enter");

    // B, on Home: the count, live.
    await B.getByRole("button", { name: "Inbox, 2 new" }).waitFor({
      timeout: 15_000,
    });
    t.expect(true, "B's inbox counts the reply and the mention, live");

    // Open: the count clears; both listed, newest first.
    await B.getByRole("button", { name: "Inbox, 2 new" }).click();
    const panel = B.getByRole("complementary", { name: "Inbox" });
    const items = panel.getByRole("listitem");
    await items
      .filter({ hasText: `look at this ${tag}` })
      .waitFor({ timeout: 10_000 });
    await B.getByRole("button", { name: "Inbox", exact: true }).waitFor();
    const first = await items.nth(0).textContent();
    const second = await items.nth(1).textContent();
    t.expect(
      first.includes("Mentioned you") && first.includes(`look at this ${tag}`),
      "the newest: the mention",
    );
    t.expect(
      second.includes("Replied to you") && second.includes(question),
      "the reply quotes B's question",
    );
    t.expect(
      (await items.nth(0).getAttribute("class")).includes("unread"),
      "unread items stand out",
    );
    await B.screenshot({ path: `${t.results}/inbox-B-panel.png` });
    await B.emulateMedia({ colorScheme: "dark" });
    await B.screenshot({ path: `${t.results}/inbox-B-panel-dark.png` });
    await B.emulateMedia({ colorScheme: null });

    // Replies only.
    await panel.getByRole("button", { name: "Replies" }).click();
    await t.until(
      async () =>
        (await items.filter({ hasText: `look at this ${tag}` }).count()) ===
          0 && (await items.filter({ hasText: `answer ${tag}` }).count()) === 1,
      "Replies shows only the reply",
    );
    await panel.getByRole("button", { name: "All" }).click();

    // A click opens the message in its channel.
    await items
      .filter({ hasText: `look at this ${tag}` })
      .getByRole("button")
      .click();
    await t.until(
      () => new URL(B.url()).pathname === t.channelUrl(),
      "the message opens in its channel",
    );
    await messages(B)
      .locator("li", { hasText: `look at this ${tag}` })
      .waitFor();
  },
};
