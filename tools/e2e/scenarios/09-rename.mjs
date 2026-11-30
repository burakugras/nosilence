// SPDX-License-Identifier: AGPL-3.0-only
// The owner renames the community; the member sees it at once (ADR 0012).
import { APP } from "../lib/api.mjs";

export default {
  name: "community rename",
  async run(t) {
    const { A, B } = t;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    const next = `${t.community.name} renamed`;
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${t.community.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const field = A.getByRole("textbox", { name: "Community name" });
    await field.fill(next);
    await field.press("Enter");
    // B, without reloading: the header and the rail.
    await B.locator(".community-header .community-name", {
      hasText: next,
    }).waitFor({ timeout: 10_000 });
    const rail = B.getByRole("navigation", { name: "Communities" });
    await t.until(
      async () =>
        (
          await rail.locator("a").evaluateAll((as) => as.map((a) => a.title))
        ).includes(next),
      `the rail shows the new name (${await rail.locator("a").evaluateAll((as) => as.map((a) => `${a.title} / ${a.getAttribute("aria-label")}`).join(" | "))})`,
      5000,
    );
    await A.keyboard.press("Escape");
    // Later scenarios find the community by its name.
    t.community.name = next;
  },
};
