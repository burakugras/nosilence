// SPDX-License-Identifier: AGPL-3.0-only
// Keyboard shortcuts (ADR 0054): A moves between channels, to an unread one
// and between communities with the keys; Escape marks a channel read; Up
// edits the last message; typing anywhere starts one; Ctrl+Shift+M mutes;
// Ctrl+/ lists them all.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "shortcuts",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E keys ${Date.now().toString(36)}`);
    const { channel: other } = await call(`/api/communities/${c.id}/channels`, {
      method: "POST",
      cookie: t.a.cookie,
      body: { name: "second", kind: "text" },
    });
    const at = (id) => new RegExp(`/c/${c.id}/${id}(\\?|$)`);
    await A.goto(APP + t.channelUrl(c));
    const box = A.getByRole("textbox", { name: /^Message / });
    await box.waitFor();

    // Alt+↓ / Alt+↑: the next channel in the list, and back.
    await A.keyboard.press("Alt+ArrowDown");
    await A.waitForURL(at(other.id));
    await A.keyboard.press("Alt+ArrowUp");
    await A.waitForURL(at(c.text.id));

    // Alt+Shift+↓: where something is unread.
    await B.goto(APP + `/c/${c.id}/${other.id}`);
    const unreadText = `over here ${Date.now().toString(36)}`;
    await say(B, unreadText);
    await A.getByRole("navigation", { name: `${c.name} channels` })
      .getByRole("link", { name: /second/ })
      .filter({ hasText: "1" })
      .waitFor({ timeout: 10_000 });
    await A.keyboard.press("Alt+Shift+ArrowDown");
    await A.waitForURL(at(other.id));
    await A.getByText(unreadText).waitFor();

    // Escape: the channel counts as read; the "new" line goes.
    await A.keyboard.press("Alt+ArrowUp");
    await A.waitForURL(at(c.text.id));
    await say(B, "never mind");
    await B.goto(APP + t.channelUrl(c));
    await say(B, `in general ${Date.now().toString(36)}`);
    await A.keyboard.press("Alt+ArrowDown");
    await A.waitForURL(at(other.id));
    await A.locator(".first-unseen").waitFor({ timeout: 10_000 });
    // The channel shows as it was at once, and what is new a moment later:
    // Escape before that would rightly leave the new message new.
    await A.getByText("never mind").waitFor();
    await A.getByRole("textbox", { name: /^Message / }).focus();
    await A.keyboard.press("Escape");
    await A.locator(".first-unseen").waitFor({ state: "detached", timeout: 5_000 });

    // Typing with nothing focused starts a message; Up edits the last one.
    await A.evaluate(() => document.activeElement?.blur());
    await A.keyboard.type("hello");
    t.expect((await box.inputValue()) === "hello", "typing went into the message box");
    await box.press("Enter");
    // In the list: the box may still hold it for a moment.
    await A.locator(".message-text").getByText("hello", { exact: true }).waitFor();
    // The live copy can show before the send returns and empties the box.
    await A.waitForFunction(
      () => document.querySelector('textarea[aria-label^="Message "]')?.value === "",
    );
    await box.press("ArrowUp");
    const edit = A.getByRole("textbox", { name: "Edit message" });
    await edit.waitFor();
    t.expect((await edit.inputValue()) === "hello", "Up opened the last message to edit");
    await edit.press("Escape");

    // Ctrl+Shift+M mutes; the button says so, and shows the keys.
    const mute = A.getByRole("button", { name: "Mute", exact: true });
    await A.keyboard.press("Control+Shift+M");
    t.expect((await mute.getAttribute("aria-pressed")) === "true", "muted by the keys");
    t.expect(
      (await mute.getAttribute("title")) === "Unmute (Ctrl+Shift+M)",
      "the tooltip shows the keys",
    );
    await A.keyboard.press("Control+Shift+M");
    t.expect((await mute.getAttribute("aria-pressed")) === "false", "unmuted again");

    // Ctrl+/ lists them.
    await A.keyboard.press("Control+/");
    const help = A.getByRole("dialog", { name: "Keyboard shortcuts" });
    await help.getByText("Previous or next unread channel").waitFor();
    await A.screenshot({ path: `${t.results}/shortcuts-help.png` });
    await A.keyboard.press("Escape");
    await help.waitFor({ state: "detached" });

    // Ctrl+Alt+↓ / ↑: the next community on the rail, and back.
    await A.keyboard.press("Control+Alt+ArrowDown");
    await A.waitForURL((url) => !url.pathname.startsWith(`/c/${c.id}`));
    await A.keyboard.press("Control+Alt+ArrowUp");
    await A.waitForURL((url) => url.pathname.startsWith(`/c/${c.id}`));
  },
};
