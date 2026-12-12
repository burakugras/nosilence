// SPDX-License-Identifier: AGPL-3.0-only
// Going back to a screen seen before shows it at once, without a skeleton,
// and what arrived meanwhile still comes (ADR 0080).
import { APP } from "../lib/api.mjs";

const SKELETONS = [
  '[aria-label="Loading messages…"]',
  '[aria-label="Loading what is new…"]',
  '.side-list[aria-busy="true"]',
].join(", ");

/** Starts noting whether a skeleton shows on `page` from now on. */
const watchSkeletons = (page) =>
  page.evaluate((selector) => {
    window.__skeletonSeen = false;
    const check = () => {
      if (document.querySelector(selector)) window.__skeletonSeen = true;
    };
    window.__skeletonWatch?.disconnect();
    window.__skeletonWatch = new MutationObserver(check);
    window.__skeletonWatch.observe(document.body, { childList: true, subtree: true });
  }, SKELETONS);
const skeletonSeen = (page) => page.evaluate(() => window.__skeletonSeen);

export default {
  name: "memory cache",
  async run(t) {
    const { A, B, expect } = t;
    const rail = A.getByRole("navigation", { name: "Communities" });
    const messages = A.getByRole("list", { name: "Messages" });

    // Both screens once, as they load the first time.
    await A.goto(APP + t.channelUrl());
    await A.getByRole("textbox", { name: /^Message / }).waitFor();
    await rail.locator(`a[href="/"]`).click();
    await A.getByRole("heading", { name: /^Welcome back/ }).waitFor();

    // Something new while A is away from the channel.
    const text = `while away ${Date.now() % 100000}`;
    await B.goto(APP + t.channelUrl());
    const box = B.getByRole("textbox", { name: /^Message / });
    await box.fill(text);
    await box.press("Enter");

    // Back to the channel: no skeleton, and the new message arrives.
    await watchSkeletons(A);
    // The community opens on its lobby; the channel is one click away.
    await rail.locator(`a[href^="/c/${t.community.id}"]`).click();
    await A.locator(".side-list").getByRole("link", { name: /^#general/ }).click();
    await messages.locator("li", { hasText: text }).waitFor({ timeout: 10_000 });
    expect(!(await skeletonSeen(A)), "no skeleton going back to the channel");

    // Back home: Catch up shows at once too.
    await watchSkeletons(A);
    await rail.locator(`a[href="/"]`).click();
    await A.getByRole("heading", { name: /^Welcome back/ }).waitFor();
    await A.waitForTimeout(500);
    expect(!(await skeletonSeen(A)), "no skeleton going back home");
  },
};
