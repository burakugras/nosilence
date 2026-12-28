// SPDX-License-Identifier: AGPL-3.0-only
// Loading shapes and toasts (ADR 0070): while Catch up and a channel load,
// grey shapes stand where the content will be; pinning and saving a message
// say so in a toast at the bottom, which goes by itself.
import { APP, freshCommunity } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";
import { messageAction, say, settled } from "../lib/ui.mjs";

const slow = (page, pattern) =>
  page.route(pattern, async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    // The page may have moved on, or the route ended, while this waited.
    await route.continue().catch(() => {});
  });

export default {
  name: "loading and toasts",
  async run(t) {
    const { A } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E toast ${Date.now() % 100000}`,
    );
    const tag = Date.now() % 100000;

    // Catch up, slowed: rows of grey shapes first.
    await slow(A, "**/api/places");
    await A.goto(`${APP}/`);
    const cards = A.locator(".catch-up .skeleton");
    await cards.waitFor({ timeout: 5_000 });
    t.expect(
      (await cards.getAttribute("aria-busy")) === "true",
      "Catch up shows loading shapes",
    );
    await setLook(A, "dark", "violet");
    await A.screenshot({ path: `${t.results}/loading-catch-up-dark.png` });
    await setLook(A, "light", "violet");
    await A.screenshot({ path: `${t.results}/loading-catch-up-light.png` });
    await cards.waitFor({ state: "detached", timeout: 10_000 });
    await A.unroute("**/api/places");

    // A channel, slowed: rows of shapes where the messages will be.
    await A.goto(APP + t.channelUrl(c));
    await say(A, `toast me ${tag}`);
    await slow(A, "**/messages?*");
    await A.reload();
    const rows = A.locator(".skeleton.messages");
    await rows.waitFor({ timeout: 5_000 });
    t.expect(true, "a channel shows loading shapes");
    await A.screenshot({ path: `${t.results}/loading-channel.png` });
    await A.unroute("**/messages?*");

    // Pin and save: each says so in a toast, which goes by itself.
    const row = A.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: `toast me ${tag}`,
    });
    await row.waitFor({ timeout: 15_000 });
    await messageAction(row, "Pin message");
    const pinned = A.locator(".toast", { hasText: "Pinned" });
    await pinned.waitFor({ timeout: 5_000 });
    t.expect(true, "pinning says Pinned");
    // The pinned bar moves the list down: point at the row once it settled
    // (a click's focus no longer keeps the toolbar, ADR 0076).
    await A.locator(".pinned-bar").waitFor({ timeout: 5_000 });
    await settled(A);
    await messageAction(row, "Save message");
    await A.locator(".toast", { hasText: "Saved" }).waitFor({ timeout: 5_000 });
    t.expect(true, "saving says Saved");
    await A.screenshot({ path: `${t.results}/toasts.png` });
    await pinned.waitFor({ state: "detached", timeout: 6_000 });
    t.expect(true, "a toast goes by itself");
  },
};
