// SPDX-License-Identifier: AGPL-3.0-only
// The connection lost and back (ADR 0101): a calm notice at the top, a plain
// error on sending, and both gone once the connection returns.
import { APP } from "../lib/api.mjs";

export default {
  name: "offline",
  async run(t) {
    const { A, expect } = t;
    await A.goto(APP + t.channelUrl());
    const box = A.getByRole("textbox", { name: /^Message / });
    await box.waitFor();
    const notice = A.locator(".connection-notice");

    await A.context().setOffline(true);
    try {
      await notice.filter({ hasText: "You are offline." }).waitFor({ timeout: 10_000 });
      await box.fill("sent while offline");
      await box.press("Enter");
      const error = A.locator(".composer-error", { hasText: "Could not connect." });
      await error.waitFor({ timeout: 10_000 });
      expect((await box.inputValue()) === "sent while offline", "the text stays in the box");
    } finally {
      await A.context().setOffline(false);
    }
    await notice.waitFor({ state: "detached", timeout: 15_000 });
    await A.locator(".composer-error").waitFor({ state: "detached", timeout: 15_000 });

    // Sent once back.
    await box.press("Enter");
    await A.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: "sent while offline" })
      .waitFor({ timeout: 10_000 });
  },
};
