// SPDX-License-Identifier: AGPL-3.0-only
// The connection lost and back (ADR 0101): a calm notice at the top, a plain
// error on sending, and both gone once the connection returns. Meanwhile who
// is online shows as unknown: the members column fades (ADR 0102).
import { APP } from "../lib/api.mjs";

export default {
  name: "offline",
  async run(t) {
    const { A, expect } = t;
    await A.goto(APP + t.channelUrl());
    const box = A.getByRole("textbox", { name: /^Message / });
    await box.waitFor();
    // The messages loaded first: this scenario is about what comes after.
    await t.until(async () => (await A.locator(".skeleton").count()) === 0, "loaded");
    const notice = A.locator(".connection-notice");

    await A.context().setOffline(true);
    try {
      await notice
        .filter({ hasText: "You are offline." })
        .waitFor({ timeout: 10_000 });
      // It fades over a moment: wait for it rather than measure once.
      await t.until(
        async () =>
          Number(
            await A.locator(".members").evaluate(
              (el) => getComputedStyle(el).opacity,
            ),
          ) < 0.6,
        "the members column fades",
      );
      await box.fill("sent while offline");
      await box.press("Enter");
      const error = A.locator(".composer-error", {
        hasText: "Could not connect.",
      });
      await error.waitFor({ timeout: 10_000 });
      expect(
        (await box.inputValue()) === "sent while offline",
        "the text stays in the box",
      );
    } finally {
      await A.context().setOffline(false);
    }
    await notice.waitFor({ state: "detached", timeout: 15_000 });
    await t.until(
      async () =>
        (await A.locator(".members").evaluate(
          (el) => getComputedStyle(el).opacity,
        )) === "1",
      "the members column is back to full",
    );
    await A.locator(".composer-error").waitFor({
      state: "detached",
      timeout: 15_000,
    });

    // Sent once back.
    await box.press("Enter");
    await A.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: "sent while offline" })
      .waitFor({ timeout: 10_000 });
  },
};
