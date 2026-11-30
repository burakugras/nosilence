// SPDX-License-Identifier: AGPL-3.0-only
// Search folds Turkish letters and case, matches word starts, filters by
// author, and opens the message (ADR 0025).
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
    await A.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: tag })
      .waitFor({ timeout: 10_000 });
    await A.getByRole("button", { name: "Close search" }).click();
  },
};
