// SPDX-License-Identifier: AGPL-3.0-only
// Channel categories (ADR 0036): the owner adds one and arranges the list by
// dragging and with the buttons; members see it at once, collapse a category
// on their own device, and a collapsed category still shows unread channels.
import { api, APP, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "categories",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E cat ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const nav = B.getByRole("navigation", { name: `${c.name} channels` });
    const listNames = () =>
      nav.getByRole("list").evaluateAll((ls) => ls.map((l) => l.getAttribute("aria-label")));

    // The two groups it always had.
    await nav.getByRole("list", { name: "Voice channels" }).waitFor();
    t.expect(
      JSON.stringify(await listNames()) === '["Text channels","Voice channels"]',
      `a new community starts as before (${await listNames()})`,
    );

    // A: Community settings → Channels.
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings.getByRole("button", { name: "Channels", exact: true }).click();

    // A new category; the voice channel dragged into it; the category moved up.
    await settings.getByRole("textbox", { name: "New category name" }).fill("Oyun");
    await settings.getByRole("button", { name: "Add category" }).click();
    const oyun = settings.getByRole("region", { name: "Oyun" });
    await oyun.waitFor({ timeout: 10_000 });
    await settings
      .getByRole("region", { name: "Voice channels" })
      .locator(".channel-row", { hasText: "General" })
      // By the grip: the middle of the row is its category menu.
      .dragTo(oyun, { sourcePosition: { x: 6, y: 12 } });
    await oyun.locator(".channel-row", { hasText: "General" }).waitFor({ timeout: 10_000 });
    // Each move waits for the order it makes, not for a fixed time (ADR 0147).
    const placeOfOyun = () =>
      settings
        .getByRole("region")
        .evaluateAll((all) => all.map((r) => r.getAttribute("aria-label")).indexOf("Oyun"));
    for (let i = 0; i < 2; i++) {
      const before = await placeOfOyun();
      await settings.getByRole("button", { name: "Move category Oyun up" }).click();
      await t.until(async () => (await placeOfOyun()) === before - 1, "Oyun moved up one place", 5000);
    }
    // The text channel out of every category, with its menu.
    await settings.getByRole("combobox", { name: "Category of general", exact: true }).selectOption("");
    await settings
      .getByRole("region", { name: "Without a category" })
      .locator(".channel-row", { hasText: "general" })
      .waitFor({ timeout: 10_000 });

    // A new text channel straight into Oyun.
    await settings.getByLabel("Channel type").selectOption("text");
    await settings.getByLabel("Category", { exact: true }).selectOption({ label: "Oyun" });
    await settings.getByLabel("New channel name").fill("duyuru");
    await settings.getByRole("button", { name: "Add channel" }).click();
    await oyun.locator(".channel-row", { hasText: "duyuru" }).waitFor({ timeout: 10_000 });
    // After the reloads of several quick changes, the latest order holds (an
    // older answer arriving last once put "general" back in its category).
    await A.waitForTimeout(1500);
    await t.until(
      async () =>
        (await settings
          .getByRole("region", { name: "Without a category" })
          .locator(".channel-row", { hasText: "general" })
          .count()) === 1,
      "the owner's view keeps the latest order",
    );
    await A.keyboard.press("Escape");

    // B, live: the channel without a category first, then Oyun first.
    await t.until(
      async () =>
        JSON.stringify(await listNames()) ===
        '["Channels","Oyun","Text channels","Voice channels"]',
      `B sees the new order (${await listNames()})`,
      10_000,
    );
    const oyunList = nav.getByRole("list", { name: "Oyun" });
    await oyunList.getByRole("button", { name: /^Join General/ }).waitFor();
    await nav.getByRole("list", { name: "Channels" }).getByRole("link", { name: /^#general/ }).waitFor();

    // B collapses Oyun: its channels hide, and it stays so after a reload.
    await nav.getByRole("button", { name: "Oyun" }).click();
    await oyunList.getByRole("button", { name: /^Join General/ }).waitFor({ state: "detached" });
    await B.reload();
    await nav.getByRole("button", { name: "Oyun", expanded: false }).waitFor({ timeout: 10_000 });
    t.expect(
      (await nav.getByRole("list", { name: "Oyun" }).getByRole("listitem").count()) === 0,
      "Oyun is still collapsed",
    );

    // Something new in duyuru shows it, collapsed or not.
    await A.getByRole("navigation", { name: `${c.name} channels` })
      .getByRole("link", { name: /^#duyuru/ })
      .click();
    await say(A, `duyuru ${Date.now().toString(36)}`);
    await nav
      .getByRole("list", { name: "Oyun" })
      .getByRole("link", { name: /^#duyuru, 1 unread/ })
      .waitFor({ timeout: 10_000 });
    // Open again for the next run's eyes.
    await nav.getByRole("button", { name: "Oyun" }).click();

    // Orders saved at the same moment wait for each other (ADR 0155): each
    // locked the rows in its own order, and the database ended one with a 500.
    // A community of its own, with enough categories for the saves to meet.
    const busy = await freshCommunity(t.a, t.b, `E2E order ${Date.now().toString(36)}`);
    for (let i = 0; i < 16; i++)
      await call(`/api/communities/${busy.id}/categories`, {
        method: "POST",
        cookie: t.a.cookie,
        body: { name: `c${i}` },
      });
    const { categories: cats, channels: chans } = await call(
      `/api/communities/${busy.id}`,
      { cookie: t.a.cookie },
    );
    const order = (list) => ({
      categories: list.map((x) => x.id),
      channels: chans.map((x) => ({ id: x.id, category_id: x.category_id })),
    });
    const orders = [order(cats), order([...cats].reverse())];
    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        api(`/api/communities/${busy.id}/layout`, {
          method: "PUT",
          cookie: t.a.cookie,
          body: orders[i % 2],
        }),
      ),
    );
    const bad = answers.map((r) => r.status).filter((s) => s >= 300);
    t.expect(bad.length === 0, `orders saved together all hold (${bad})`);
  },
};
