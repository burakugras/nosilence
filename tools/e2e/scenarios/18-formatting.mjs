// SPDX-License-Identifier: AGPL-3.0-only
// Formatting (ADR 0035): marks become bold, italic, code, a spoiler, a quote and
// a code block for the other person; links open outside the app; Ctrl+B wraps.
import { APP } from "../lib/api.mjs";

export default {
  name: "formatting",
  async run(t) {
    const { A, B } = t;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    const tag = `bicim${Date.now().toString(36)}`;
    // A link to the app itself: no outside site needed.
    const link = `${APP}/?from=${tag}`;

    // Ctrl+B wraps the selected word.
    const composer = A.getByRole("textbox", { name: /^Message / });
    await composer.fill(`kalın ${tag}`);
    await composer.press("Control+a");
    await composer.press("Control+b");
    const wrapped = await composer.inputValue();
    t.expect(wrapped === `**kalın ${tag}**`, `Ctrl+B wraps (${wrapped})`);
    await composer.press("Enter");

    // Sent as typed: the list shows it formatted, not as this text.
    await composer.fill(
      `> alıntı ${tag}\n*italik* \`kod\` ||sır ${tag}|| ${link}\n\`\`\`\n**olduğu gibi**\n\`\`\``,
    );
    await composer.press("Enter");

    // B sees the formatting.
    const list = B.getByRole("list", { name: "Messages" });
    await list
      .locator("strong", { hasText: `kalın ${tag}` })
      .waitFor({ timeout: 10_000 });
    const item = list.locator("li", { hasText: `alıntı ${tag}` }).last();
    await item.waitFor({ timeout: 10_000 });
    await item.locator("blockquote", { hasText: `alıntı ${tag}` }).waitFor();
    await item.locator("em", { hasText: "italik" }).waitFor();
    await item.locator(":not(pre) > code", { hasText: "kod" }).waitFor();
    await item.locator("pre code", { hasText: "**olduğu gibi**" }).waitFor();

    // The spoiler hides its text until it is selected.
    const spoiler = item.getByRole("button", {
      name: "Spoiler, select to show",
    });
    const hidden = await spoiler.evaluate(
      (el) => getComputedStyle(el.firstElementChild).visibility,
    );
    t.expect(hidden === "hidden", `the spoiler hides its text (${hidden})`);
    const label = await spoiler.evaluate(
      (el) => getComputedStyle(el, "::after").content,
    );
    t.expect(label === '"SPOILER"', `a closed spoiler says SPOILER (${label})`);
    await item.screenshot({ path: `${t.results}/spoiler-closed.png` });
    await spoiler.click();
    await item.locator(".spoiler.shown", { hasText: `sır ${tag}` }).waitFor();

    // The link opens in a new tab, not in place of the app.
    const [tab] = await Promise.all([
      B.context().waitForEvent("page", { timeout: 10_000 }),
      item.getByRole("link", { name: link }).click(),
    ]);
    await tab.waitForLoadState("domcontentloaded").catch(() => undefined);
    t.expect(tab.url() === link, `the new tab has the address (${tab.url()})`);
    const opener = await tab.evaluate(() => window.opener === null);
    t.expect(opener, "the new tab cannot reach the app");
    await tab.close();
    t.expect(
      B.url().startsWith(APP + t.channelUrl()),
      "the app stays where it was",
    );
  },
};
