// SPDX-License-Identifier: AGPL-3.0-only
// Around the messages (ADR 0076): previews show people's names, not their
// usernames; the reply bar shows what is answered; a new thread takes the
// cursor and its first message is not "new"; a click leaves no second toolbar.
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "message-surroundings",
  async run(t) {
    const { A, B } = t;
    await A.goto(APP + t.channelUrl());
    await B.goto(APP + t.channelUrl());
    const stamp = Date.now();
    const first = `Who brings the map ${stamp}?`;
    await say(B, first);
    await say(B, `@${t.a.user.username} you said you would ${stamp}`);

    // The inbox writes the mention with the name.
    await A.getByRole("button", { name: /^Inbox/ }).click();
    const inbox = A.getByRole("complementary", { name: "Inbox" });
    const hit = inbox
      .getByRole("listitem")
      .filter({ hasText: `you said you would ${stamp}` });
    await hit.waitFor({ timeout: 10_000 });
    const shown = await hit.locator(".search-hit-text").textContent();
    t.expect(
      shown.includes(`@${t.a.user.display_name} you said`) &&
        !shown.includes(`@${t.a.user.username}`),
      `the inbox shows the name, not the username: ${shown}`,
    );
    await A.getByRole("button", { name: "Close the inbox" }).click();

    // The reply bar quotes what is answered.
    const list = A.getByRole("list", { name: "Messages" });
    const row = list.locator("li", { hasText: first }).last();
    await row.hover();
    await row.getByRole("button", { name: "Reply" }).click();
    const bar = A.locator(".reply-bar");
    t.expect(
      (await bar.textContent()).includes(first),
      "the reply bar shows the message it answers",
    );
    await A.keyboard.press("Escape");

    // Only one toolbar: the clicked message's goes when another is pointed at.
    await row.hover();
    await row.getByRole("button", { name: "Pin message" }).click();
    const other = list
      .locator("li", { hasText: `you said you would ${stamp}` })
      .last();
    await other.hover();
    await A.waitForTimeout(200);
    const toolbars = await A.locator(".message-actions:visible").count();
    t.expect(toolbars === 1, `one toolbar on screen, not ${toolbars}`);

    // A new thread: the cursor is in its box; its first message is not new.
    await row.hover();
    await row.getByRole("button", { name: "Start a thread" }).click();
    const panel = A.getByRole("complementary", { name: /^Thread: / });
    await panel.waitFor({ timeout: 10_000 });
    const box = panel.getByRole("textbox", { name: /^Message / });
    await t.until(
      () => box.evaluate((el) => el === document.activeElement),
      "the thread's box has the cursor",
      3000,
    );
    await A.waitForTimeout(500);
    t.expect(
      (await panel.getByText("New", { exact: true }).count()) === 0 &&
        (await panel.getByRole("button", { name: /new message/ }).count()) ===
          0,
      "the thread's first message is not marked new",
    );
    await A.keyboard.type(`On it ${stamp}`);
    await A.keyboard.press("Enter");
    await panel
      .getByRole("list", { name: "Messages" })
      .locator("li", { hasText: `On it ${stamp}` })
      .waitFor({ timeout: 10_000 });
    await panel.getByRole("button", { name: "Close the thread" }).click();
  },
};
