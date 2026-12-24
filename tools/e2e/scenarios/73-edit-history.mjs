// SPDX-License-Identifier: AGPL-3.0-only
// Edit history (ADR 0122): B edits a message twice; B and A (the owner, who
// may delete anyone's messages) open "(edited)" and see the earlier
// versions, newest first. In a message of A's, B (a member) sees only the
// mark.
import { APP, freshCommunity } from "../lib/api.mjs";
import { messageAction, say } from "../lib/ui.mjs";

async function edit(page, row, text) {
  await messageAction(row, "Edit message");
  const box = row.getByRole("textbox");
  await box.fill(text);
  await box.press("Enter");
  await row.getByText(text).waitFor({ timeout: 10_000 });
}

export default {
  name: "edit-history",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E history ${Date.now().toString(36)}`,
    );
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const tag = Date.now().toString(36);
    const rowOf = (p, text) =>
      p
        .getByRole("list", { name: "Messages" })
        .locator("li", { hasText: text })
        .last();

    const id = await say(B, `meet at eight ${tag}`);
    const row = B.locator(`li[data-message-id="${id}"]`);
    await edit(B, row, `meet at nine ${tag}`);
    await edit(B, row, `meet at ten ${tag}`);

    for (const p of [B, A]) {
      const mark = rowOf(p, `meet at ten ${tag}`).getByRole("button", {
        name: "(edited)",
      });
      await mark.waitFor({ timeout: 10_000 });
      await mark.click();
      const history = p.getByRole("dialog", { name: "Edit history" });
      const texts = history.locator(".edit-history-text");
      await texts.nth(2).waitFor({ timeout: 10_000 });
      const shown = await texts.allTextContents();
      t.expect(
        JSON.stringify(shown) ===
          JSON.stringify([
            `meet at ten ${tag}`,
            `meet at nine ${tag}`,
            `meet at eight ${tag}`,
          ]),
        `the history shows now, then each earlier version (${shown})`,
      );
      await p.keyboard.press("Escape");
      await history.waitFor({ state: "detached" });
    }

    // A's message, edited: B sees "(edited)", not a way into its history.
    const aId = await say(A, `rules updated ${tag}`);
    await edit(A, A.locator(`li[data-message-id="${aId}"]`), `rules v2 ${tag}`);
    const onB = rowOf(B, `rules v2 ${tag}`);
    await onB.getByText("(edited)").waitFor({ timeout: 10_000 });
    t.expect(
      (await onB.getByRole("button", { name: "(edited)" }).count()) === 0,
      "a member cannot open someone else's edit history",
    );
  },
};
