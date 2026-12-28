// SPDX-License-Identifier: AGPL-3.0-only
// Polish (ADR 0144): the lobby's room card keeps its margins; the shortcuts
// and settings dialogs fade their foot while more is below; the sign-in
// card's links follow the button closely; the day's first message keeps its
// tools clear of the day's line.
import { APP } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";
import { say, settled } from "../lib/ui.mjs";

const rect = (locator) =>
  locator.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

export default {
  name: "polish edges",
  async run(t) {
    const { A } = t;
    await A.setViewportSize({ width: 1280, height: 860 });

    for (const theme of ["light", "dark"]) {
      // The lobby's room card, inside the page with room either side.
      await A.goto(APP + t.channelUrl());
      await setLook(A, theme);
      await A.locator(".side-list").getByText("Lobby", { exact: true }).click();
      const card = await rect(A.locator(".lobby-rooms > ul"));
      const page = await rect(A.locator(".main-scroll"));
      t.expect(
        card.left - page.left >= 16 && page.right - card.right >= 16,
        `the lobby card has margins (${Math.round(card.left - page.left)}, ${Math.round(page.right - card.right)}, ${theme})`,
      );

      // Shortcuts: the list's foot fades while more is below, not at the end.
      await A.goto(APP + t.channelUrl());
      // The shortcut works once the app is up: its composer shows.
      await A.locator("form.composer, .composer-area").first().waitFor();
      await setLook(A, theme);
      await A.keyboard.press("Control+/");
      const list = A.locator(".shortcuts.scrolls");
      await list.waitFor();
      await t.until(
        async () =>
          ((await list.getAttribute("data-more")) ?? "").includes("below"),
        `the shortcuts fade at the foot (${theme})`,
      );
      t.expect(
        (await list.evaluate((e) => getComputedStyle(e).maskImage)) !== "none",
        `the shortcuts' foot is masked (${theme})`,
      );
      // The dialog may still be settling its focus: scroll until it holds.
      await t.until(
        async () =>
          !(
            (await list.evaluate((e) => {
              e.scrollTop = e.scrollHeight;
              return e.dataset.more;
            })) ?? ""
          ).includes("below"),
        `no fade at the shortcuts' end (${theme})`,
      );
      await A.keyboard.press("Escape");

      // Settings: Voice and video is longer than the window.
      await A.locator(".user-panel")
        .getByRole("button", { name: /settings/i })
        .first()
        .click();
      const section = A.locator(".settings > section.fade-foot");
      await section.waitFor();
      await A.getByRole("dialog")
        .getByRole("button", { name: "Voice and video", exact: true })
        .click();
      await t.until(
        async () =>
          ((await section.getAttribute("data-more")) ?? "").includes("below"),
        `the settings page fades at the foot (${theme})`,
      );
      await A.keyboard.press("Escape");
    }

    // The day's first message: its tools clear of the day's line.
    await A.goto(APP + t.channelUrl());
    await setLook(A, "light");
    const word = `edges ${Date.now() % 100000}`;
    await say(A, word);
    const first = A.locator(".messages li.day-divider + li").last();
    await first.hover();
    const tools = await rect(first.locator(".message-actions"));
    const line = await rect(first.locator("xpath=preceding-sibling::li[1]"));
    t.expect(
      tools.top - line.bottom >= 4,
      `the tools clear the day's line (${Math.round(tools.top - line.bottom)}px)`,
    );

    // Sign in, register: the links close under the button.
    const ctx = await A.context().browser().newContext();
    const L = await ctx.newPage();
    await L.setViewportSize({ width: 1280, height: 860 });
    try {
      for (const path of ["/login", "/register"]) {
        await L.goto(APP + path);
        // Measured once the card is whole (the Google button comes with the
        // providers' answer), has come in, and the fonts are there.
        await L.waitForLoadState("networkidle");
        await L.evaluate(() => document.fonts.ready);
        await settled(L);
        const button = await rect(
          L.locator(".auth-card form button[type=submit]"),
        );
        const links = await rect(L.locator(".auth-card .stack-form + p"));
        const gap = links.top - button.bottom;
        t.expect(
          gap <= 36,
          `${path}: the links ${Math.round(gap)}px under the button`,
        );
        const cardBox = await rect(L.locator(".auth-card"));
        const heading = await rect(L.locator(".auth-card h2"));
        const over = heading.top - cardBox.top;
        const under = cardBox.bottom - links.bottom;
        t.expect(
          Math.abs(over - under) <= 8,
          `${path}: as much room under the links as over the heading (${Math.round(over)}, ${Math.round(under)})`,
        );
      }
    } finally {
      await ctx.close();
    }
  },
};
