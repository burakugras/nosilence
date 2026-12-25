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

/**
 * Hovers a message `row` and clicks its toolbar button `name`. The row can
 * move from under the pointer (the "New" line going, a bar above it showing),
 * which hides the toolbar: then it hovers again.
 */
export async function messageAction(row, name, tries = 5) {
  for (let i = 1; ; i++) {
    await row.hover();
    try {
      await row.getByRole("button", { name }).click({ timeout: 2_000 });
      return;
    } catch (e) {
      if (i >= tries) throw e;
    }
  }
}

/**
 * Waits until the page has stopped moving: no transition or animation running
 * (endless ones, such as a spinner or a speaking ring, do not count), then two
 * frames. In place of a fixed pause before a screenshot or a measure: as long
 * as needed, no longer (ADR 0147).
 */
export async function settled(page, timeout = 5_000) {
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every(
          (a) =>
            a.playState !== "running" ||
            a.effect?.getComputedTiming().iterations === Infinity,
        ),
    null,
    { timeout, polling: "raf" },
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}
