// SPDX-License-Identifier: AGPL-3.0-only
// Catch up keeps a preview's place while its message opens, so the cards do
// not jump; the call's tab in the right column opens its room (ADR 0078).
import { APP } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "steady catch up",
  async run(t) {
    const { A, B } = t;

    // A message for A in their conversation with B.
    await B.goto(`${APP}/messages/${t.dm}`);
    const text = `Are you around later ${Date.now()}?`;
    const box = B.getByRole("textbox", { name: /^Message / });
    await box.fill(text);
    await box.press("Enter");
    await B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: text })
      .waitFor({ timeout: 10_000 });

    // Its newest message is slow to come: the card keeps a line for it.
    let release;
    const held = new Promise((r) => (release = r));
    await A.route(/\/messages(\?|$)/, async (route) => {
      await held;
      await route.continue();
    });
    await A.goto(`${APP}/`);
    const card = A.locator(".catch-up-card", {
      has: A.locator(".catch-up-title", { hasText: t.b.user.display_name }),
    }).first();
    await card.waitFor({ timeout: 10_000 });
    await card.locator(".catch-up-preview.pending").waitFor({ timeout: 5000 });
    const before = await card.boundingBox();
    release();
    await card
      .locator(".catch-up-preview.arrived", { hasText: text })
      .waitFor({ timeout: 10_000 });
    const after = await card.boundingBox();
    await A.unroute(/\/messages(\?|$)/);
    t.expect(
      (await card.locator(".catch-up-preview.pending").count()) === 0 &&
        Math.abs(after.height - before.height) <= 2,
      `the card keeps its height (${before.height} -> ${after.height})`,
    );

    // In a call, away from the room: the room's tab opens it.
    await joinVoice(t, A, t.community);
    await A.getByRole("link", { name: /^#general/ }).first().click();
    const tab = A.getByRole("tab", { name: /·/ });
    await tab.waitFor({ timeout: 10_000 });
    await tab.click();
    await t.until(
      () => new URL(A.url()).pathname === `/c/${t.community.id}/${t.community.voice.id}`,
      "the room's tab opens the room",
      5000,
    );
    await A.getByRole("button", { name: "Leave call" }).first().click();
  },
};
