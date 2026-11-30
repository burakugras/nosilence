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
  const item = page
    .getByRole("list", { name: "Messages" })
    .locator("li", { hasText: text })
    .last();
  await item.waitFor({ timeout: 10_000 });
  return item.getAttribute("data-message-id");
}
