// SPDX-License-Identifier: AGPL-3.0-only
// Send, see it live, edit, reply, delete (ADR 0008, 0019).
import { APP } from "../lib/api.mjs";

export default {
  name: "messages",
  async run(t) {
    const { A, B } = t;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    const text = `hello from A ${Date.now()}`;
    const composer = A.getByRole("textbox", { name: /^Message / });
    await composer.fill(text);
    await composer.press("Enter");
    const onB = B.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: text,
    });
    await onB.waitFor({ timeout: 10_000 });

    // A edits it; B sees the new text and "(edited)".
    const mine = A.getByRole("list", { name: "Messages" }).locator(
      "li:not(.has-reply)",
      { hasText: text },
    );
    await mine.hover();
    await mine.getByRole("button", { name: "Edit message" }).click();
    const box = mine.getByRole("textbox");
    await box.fill(`${text} (changed)`);
    await box.press("Enter");
    await B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: `${text} (changed)` })
      .getByText("(edited)")
      .waitFor({ timeout: 10_000 });

    // B replies; A sees the quote of the original.
    await onB.hover();
    await onB.getByRole("button", { name: "Reply" }).click();
    const answer = `answer from B ${Date.now()}`;
    const bComposer = B.getByRole("textbox", { name: /^Message / });
    await bComposer.fill(answer);
    await bComposer.press("Enter");
    const reply = A.getByRole("list", { name: "Messages" }).locator(
      "li.has-reply",
      { hasText: answer },
    );
    await reply.waitFor({ timeout: 10_000 });
    t.expect(
      (await reply.textContent()).includes(text),
      "the reply quotes the original",
    );

    // A deletes the original; it disappears for B.
    await mine.hover();
    await mine.getByRole("button", { name: "Delete message" }).click();
    await t.until(
      async () =>
        (await B.getByRole("list", { name: "Messages" })
          .locator("li:not(.has-reply)", { hasText: `${text} (changed)` })
          .count()) === 0,
      "the deleted message disappears for B",
    );
  },
};
