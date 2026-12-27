// SPDX-License-Identifier: AGPL-3.0-only
// The wide polish round (ADR 0157): the app in longer languages and narrow
// windows, switched while it is open. Names follow the language, words fit
// their places, and an open panel stays inside a window that changes size.
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";

const speak = (page, language) =>
  page.evaluate(async (language) => {
    const { setLanguage } = await import("/e2e/i18n.js");
    await setLanguage(language);
  }, language);

// How far a box runs past the window, in px.
const outside = (locator) =>
  locator.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return Math.max(0, r.right - innerWidth, -r.left, r.bottom - innerHeight);
  });

export default {
  name: "long words",
  async run(t) {
    const { A } = t;
    await A.setViewportSize({ width: 1280, height: 800 });
    await A.goto(APP + t.channelUrl());
    await settled(A);

    // A panel opened in a wide window, the window made narrow.
    await A.getByRole("button", { name: "Pinned messages" }).first().click();
    const pins = A.locator(".popover").last();
    await pins.waitFor();
    await A.setViewportSize({ width: 760, height: 640 });
    await t.until(
      async () => (await outside(pins)) === 0,
      "the open panel follows the window's size",
    );
    await A.keyboard.press("Escape");

    // The placeholder stays on one line in every language.
    for (const language of ["ru", "de", "tr", "en"]) {
      await speak(A, language);
      const lines = await A.locator(".composer textarea")
        .first()
        .evaluate((e) => getComputedStyle(e, "::placeholder").whiteSpace);
      t.expect(lines === "nowrap", `one line to write on in ${language}`);
    }

    // Community settings at a phone's width: the sections in one low row, the
    // open one in sight, no colour's name past its card.
    await A.setViewportSize({ width: 420, height: 760 });
    await A.getByRole("button", { name: "Channels", exact: true }).click();
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${t.community.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog").last();
    await settings.getByRole("heading", { name: "Overview" }).waitFor();
    for (const language of ["tr", "ru", "de"]) {
      await speak(A, language);
      await settled(A);
      const nav = await settings.locator("nav").boundingBox();
      t.expect(
        nav.height < 64,
        `the sections take one row in ${language} (${nav.height})`,
      );
      const cut = await settings
        .locator(".community-colors .tone-card")
        .evaluateAll((cards) =>
          cards
            .filter((c) => c.scrollWidth > c.clientWidth)
            .map((c) => c.textContent),
        );
      t.expect(cut.length === 0, `colour names fit in ${language} (${cut})`);
    }
    await speak(A, "en");
    await settings
      .locator("nav")
      .getByRole("button", { name: "Invites", exact: true })
      .click();
    await t.until(
      () =>
        settings.locator('nav [aria-current="page"]').evaluate((e) => {
          const r = e.getBoundingClientRect();
          const n = e.parentElement.getBoundingClientRect();
          return r.left >= n.left - 1 && r.right <= n.right + 1;
        }),
      "the open section is in sight",
    );
    await A.keyboard.press("Escape");
    await A.setViewportSize({ width: 1280, height: 800 });
  },
};
