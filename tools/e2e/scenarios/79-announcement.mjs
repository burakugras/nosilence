// SPDX-License-Identifier: AGPL-3.0-only
// Announcement channels (ADR 0131): the owner switches a text channel to one
// in the channel settings. The member sees a megaphone, reads, reacts, but
// has no composer, and the server refuses a message all the same; the owner
// writes. Switched back, the member writes again.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "announcement",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E news ${Date.now().toString(36)}`,
    );
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    await B.locator("form.composer").waitFor({ timeout: 10_000 });

    const toggle = async () => {
      await A.locator(".community-header .community-name").click();
      await A.getByRole("dialog", { name: `${c.name} menu` })
        .getByRole("button", { name: "Community settings" })
        .click();
      const settings = A.getByRole("dialog", { name: c.name });
      await settings
        .getByRole("button", { name: "Channels", exact: true })
        .click();
      const button = settings.getByRole("button", {
        name: `Announcement channel: only moderators write in ${c.text.name}`,
      });
      const was = await button.getAttribute("aria-pressed");
      await button.click();
      await t.until(
        async () => (await button.getAttribute("aria-pressed")) !== was,
        "the switch changes",
      );
      await A.keyboard.press("Escape");
      await settings.waitFor({ state: "detached" });
    };

    await toggle();
    const note = B.locator(".composer-closed");
    await note
      .getByText("Only moderators post in this channel.")
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await B.locator("form.composer").count()) === 0,
      "no composer for the member",
    );
    const link = B.getByRole("navigation", {
      name: `${c.name} channels`,
    }).getByRole("link", {
      name: new RegExp(`^#${c.text.name}, announcements`),
    });
    await link.waitFor({ timeout: 10_000 });

    // The server says no even without the app.
    let refused = "";
    try {
      await call(`/api/channels/${c.text.id}/messages`, {
        method: "POST",
        cookie: t.b.cookie,
        body: { content: "x", key_version: 1 },
      });
    } catch (e) {
      refused = String(e.message ?? e);
    }
    t.expect(
      /403|moderators/.test(refused),
      `the server refuses the member (${refused})`,
    );

    // The owner writes; the member reads it.
    const text = `big news ${Date.now().toString(36)}`;
    await say(A, text);
    const row = B.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: text,
    });
    await row.waitFor({ timeout: 10_000 });

    // Back to an ordinary channel: the member writes again.
    await toggle();
    await B.locator("form.composer").waitFor({ timeout: 10_000 });
    await say(B, `thanks ${Date.now().toString(36)}`);
  },
};
