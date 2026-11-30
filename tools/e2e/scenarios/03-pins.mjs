// SPDX-License-Identifier: AGPL-3.0-only
// Pinning: the bar for everyone, its rotation, the list, the limit of 5 (ADR 0023).
import { APP, call } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "pins",
  async run(t) {
    const { A, B } = t;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    // Sent from the composers: messages are sealed in the app (ADR 0030).
    const sent = [];
    for (let i = 1; i <= 6; i++)
      sent.push({ id: await say(i % 2 ? A : B, `pin candidate ${i}`) });

    // A pins the first one from the message; B's bar shows it.
    const first = A.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: "pin candidate 1",
    });
    await first.hover();
    await first.getByRole("button", { name: "Pin message" }).click();
    await B.getByRole("button", {
      name: /^Pinned message 1 of 1, .*pin candidate 1/,
    }).waitFor({ timeout: 10_000 });
    t.expect(
      (await B.getByRole("list", { name: "Messages" })
        .locator("li.pinned")
        .count()) === 1,
      "the pinned message is marked for B",
    );

    // Four more (the limit is 5); the bar rotates through them.
    for (const m of sent.slice(1, 5))
      await call(`/api/messages/${m.id}/pin`, {
        method: "PUT",
        cookie: t.a.cookie,
      });
    await B.reload();
    const bar = B.getByRole("button", { name: /^Pinned message \d of 5/ });
    await bar.waitFor({ timeout: 10_000 });
    const label = await bar.getAttribute("aria-label");
    await t.until(
      async () => (await bar.getAttribute("aria-label")) !== label,
      "the pinned bar moves on to the next message",
      8000,
    );

    // A sixth is refused, with the reason.
    await A.reload();
    const sixth = A.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: "pin candidate 6",
    });
    await sixth.hover();
    await sixth.getByRole("button", { name: "Pin message" }).click();
    await A.getByRole("alert")
      .filter({ hasText: "at most 5 pinned messages" })
      .waitFor({ timeout: 5000 });

    // B's list shows the five; a click jumps to the message.
    await B.getByRole("button", {
      name: "Pinned messages",
      exact: true,
    }).click();
    const list = B.getByRole("dialog", { name: "Pinned messages" });
    await list
      .getByRole("button", { name: /Show the message$/ })
      .first()
      .waitFor();
    t.expect(
      (await list
        .getByRole("button", { name: /Show the message$/ })
        .count()) === 5,
      "the list has 5 pins",
    );
    await list
      .getByRole("button", { name: /pin candidate 2\. Show the message$/ })
      .click();
    await B.getByRole("list", { name: "Messages" })
      .locator("li.flash", { hasText: "pin candidate 2" })
      .waitFor({ timeout: 5000 });
  },
};
