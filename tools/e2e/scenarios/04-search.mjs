// SPDX-License-Identifier: AGPL-3.0-only
// Search folds Turkish letters and case, matches word starts, filters by
// author, and opens the message (ADR 0025). The empty field offers its
// filters, and the opened result stays marked (ADR 0116).
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "search",
  async run(t) {
    const { A, B } = t;
    const tag = `zq${Date.now().toString(36)}`;
    // Encrypted: the words reach the server only as keyed fingerprints (ADR 0030).
    await B.goto(APP + t.channelUrl());
    await say(B, `Yarın ÇALIŞIYORUM, görüşürüz ${tag}`);
    await A.goto(APP + t.channelUrl());
    const box = A.getByRole("searchbox", {
      name: `Search ${t.community.name}`,
    });
    const results = A.getByRole("complementary", { name: "Search results" });

    // Empty and focused: the filters, one click away.
    await box.click();
    const hints = A.getByRole("group", { name: "Search filters" });
    await hints.getByRole("button", { name: /from:@/ }).click();
    t.expect((await box.inputValue()) === "from:@", "a filter hint writes itself in");
    t.expect(await box.evaluate((b) => b === document.activeElement), "and the field keeps focus");
    await hints.waitFor({ state: "hidden" });

    await box.fill(`calisiyor ${tag}`);
    await box.press("Enter");
    await results
      .getByRole("status")
      .filter({ hasText: "1 result" })
      .waitFor({ timeout: 10_000 });

    // Only A's messages: none.
    await box.fill(`from:@${t.a.user.username} ${tag}`);
    await box.press("Enter");
    await results.getByText(/No messages found/).waitFor({ timeout: 10_000 });

    // From B, and opening it shows the message in its channel.
    await box.fill(`from:@${t.b.user.username} gorusur ${tag}`);
    await box.press("Enter");
    await results
      .getByRole("status")
      .filter({ hasText: "1 result" })
      .waitFor({ timeout: 10_000 });
    await results.locator(".search-hit").first().click();
    t.expect(
      (await results.locator(".search-hit").first().getAttribute("aria-current")) === "true",
      "the opened result stays marked",
    );
    await A.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: tag })
      .waitFor({ timeout: 10_000 });
    await A.getByRole("button", { name: "Close search" }).click();
  },
};
