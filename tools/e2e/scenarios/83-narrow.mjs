// SPDX-License-Identifier: AGPL-3.0-only
// A narrow window (ADR 0154): Catch up's three ideas wrap inside the page;
// in community settings the members' names stay in sight and no row's tools
// run past the page's edge.
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";

// Everything in the page that ends past its padding's right edge.
const past = (page, selector) =>
  page.evaluate((selector) => {
    const box = document.querySelector(selector);
    const edge =
      box.getBoundingClientRect().right -
      parseFloat(getComputedStyle(box).paddingRight);
    return [
      ...box.querySelectorAll("button:not(.close), select, strong, .role-tag"),
    ]
      .filter((e) => e.getBoundingClientRect().right > edge + 1)
      .map((e) => e.textContent.trim() || e.getAttribute("aria-label"));
  }, selector);

export default {
  name: "narrow window",
  async run(t) {
    const { A } = t;
    const c = t.community;

    await A.setViewportSize({ width: 860, height: 700 });
    await A.goto(APP + "/");
    await settled(A);
    // The ideas show when there is nothing to catch up on.
    const all = A.getByRole("button", { name: "Mark all read" });
    await A.locator(".catch-up-ideas")
      .or(all)
      .first()
      .waitFor({ timeout: 10_000 });
    if (await all.isVisible()) await all.click();
    await A.locator(".catch-up-ideas").waitFor({ timeout: 10_000 });
    const ideas = await A.evaluate(() => {
      const list = document.querySelector(".catch-up-ideas");
      return {
        list: list.getBoundingClientRect().right,
        page: list.parentElement.getBoundingClientRect().right,
      };
    });
    t.expect(
      ideas.list <= ideas.page + 1,
      `the ideas stay inside the page (${Math.round(ideas.list)} <= ${Math.round(ideas.page)})`,
    );

    for (const width of [720, 420]) {
      await A.setViewportSize({ width, height: 700 });
      await A.goto(APP + t.channelUrl());
      await settled(A);
      if (width < 700) {
        await A.getByRole("button", { name: "Channels", exact: true }).click();
      }
      await A.locator(".community-header .community-name").click();
      await A.getByRole("dialog", { name: `${c.name} menu` })
        .getByRole("button", { name: "Community settings" })
        .click();
      const settings = A.getByRole("dialog").last();
      for (const name of ["Members and roles", "Channels"]) {
        await settings
          .locator("nav")
          .getByRole("button", { name, exact: true })
          .click();
        await settings.getByRole("heading", { name, level: 2 }).waitFor();
        await settings
          .locator(name === "Channels" ? ".channel-row" : ".member-who strong")
          .first()
          .waitFor({ timeout: 10_000 });
        await settled(A);
        const cut = await past(A, ".settings > section");
        t.expect(
          cut.length === 0,
          `${name} at ${width}px: nothing past the edge (${cut})`,
        );
        if (name === "Members and roles") {
          const names = await settings
            .locator(".member-who strong")
            .evaluateAll((list) =>
              list.map((e) => e.getBoundingClientRect().width),
            );
          t.expect(
            names.length > 0 && names.every((w) => w > 20),
            `the members' names are in sight at ${width}px (${names})`,
          );
        }
      }
      await A.keyboard.press("Escape");
    }
  },
};
