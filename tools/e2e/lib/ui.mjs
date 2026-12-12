// SPDX-License-Identifier: AGPL-3.0-only
// Doing things the way a person does, in the open channel.

/**
 * Sends `text` from the composer of the channel open on `page`, as a person
 * would (messages are end-to-end encrypted in the app, ADR 0030). Returns the
 * message id once it shows.
 */
export async function say(page, text) {
  const composer = page.getByRole("textbox", { name: /^Message / });
  await composer.fill(text);
  await composer.press("Enter");
  // A mention shows as the person's display name (ADR 0068): look for the
  // longest part of the text without one.
  const part =
    text
      .split(/@[a-z0-9_.]+/i)
      .map((s) => s.trim())
      .sort((x, y) => y.length - x.length)[0] || text;
  const item = page
    .getByRole("list", { name: "Messages" })
    .locator("li", { hasText: part })
    .last();
  await item.waitFor({ timeout: 10_000 });
  return item.getAttribute("data-message-id");
}
