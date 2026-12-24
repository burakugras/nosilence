// SPDX-License-Identifier: AGPL-3.0-only
// Webhooks (ADR 0123): A (the owner) makes one in Community settings and gets
// its link once; an outside service posts through it with a card; B sees the
// post under the webhook's name, tagged as not end-to-end encrypted. A new
// link retires the old one; the moderation log tells what happened.
import { APP, api, freshCommunity } from "../lib/api.mjs";
import { confirmIn } from "../lib/confirm.mjs";

export default {
  name: "webhooks",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E webhooks ${Date.now().toString(36)}`,
    );
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const tag = Date.now().toString(36);

    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings
      .getByRole("button", { name: "Webhooks", exact: true })
      .click();
    await settings
      .getByRole("textbox", { name: "Name", exact: true })
      .fill("CI");
    await settings.getByRole("button", { name: "Create webhook" }).click();
    const field = settings.getByRole("textbox", { name: "Webhook link" });
    await field.waitFor({ timeout: 10_000 });
    const first = new URL(await field.inputValue()).pathname;
    t.expect(
      /^\/api\/hooks\/[0-9a-f-]+\/[A-Za-z0-9_-]+$/.test(first),
      `a link to post to (${first})`,
    );

    const post = (path, body) => api(path, { method: "POST", body });
    const sent = await post(first, {
      content: `Build passed ${tag} @everyone`,
      username: "GitHub",
      embeds: [
        {
          title: `main #${tag}`,
          description: "All green",
          url: "https://example.com/ci",
          color: 0x2ea043,
        },
      ],
    });
    t.expect(
      sent.status === 204,
      `the service's post is taken (${sent.status})`,
    );

    const row = B.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: `Build passed ${tag}`,
    });
    await row.waitFor({ timeout: 10_000 });
    t.expect(
      (await row.locator(".message-head strong").textContent()) === "GitHub",
      "posted under the name it gave",
    );
    await row.getByText("not end-to-end encrypted").waitFor();
    const card = row.getByRole("link", { name: `main #${tag}` });
    t.expect(
      (await card.getAttribute("href")) === "https://example.com/ci",
      "the card's title links",
    );
    t.expect(
      (await row.locator(".mention").count()) === 0,
      "@everyone in a webhook post names no one",
    );

    // A new link: the old one stops working, the new one posts.
    await settings.getByRole("button", { name: "New link for CI" }).click();
    await confirmIn(A, "Make a new link");
    await A.waitForFunction(
      ([old]) => {
        const f = document.querySelector('input[aria-label="Webhook link"]');
        return f && !f.value.endsWith(old);
      },
      [first.split("/").pop()],
    );
    const second = new URL(await field.inputValue()).pathname;
    const stale = await post(first, { content: "old link" });
    t.expect(stale.status === 404, `the old link is retired (${stale.status})`);
    t.expect(
      (await post(second, { content: `second ${tag}` })).status === 204,
      "the new link posts",
    );
    await B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: `second ${tag}` })
      .waitFor({ timeout: 10_000 });

    await settings
      .getByRole("button", { name: "Moderation log", exact: true })
      .click();
    await settings
      .getByText(/made a new link for the webhook CI/)
      .waitFor({ timeout: 10_000 });
    await settings.getByText(/created the webhook CI/).waitFor();
  },
};
