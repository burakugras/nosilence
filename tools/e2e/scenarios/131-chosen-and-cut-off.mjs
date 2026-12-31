// SPDX-License-Identifier: AGPL-3.0-only
// The chosen one of a few looks the same everywhere and stays readable in every
// colour, a form taller than the window keeps its buttons in sight, and each
// row of a member's card has its icon (ADR 0203).
import { APP } from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { settled } from "../lib/ui.mjs";

const TONES = ["violet", "ocean", "matcha", "peach", "graphite"];

export default {
  name: "chosen and cut off",
  async run(t) {
    const errors = [];
    const P = await signedInPage(t.A.context().browser(), t.a, errors);
    P.setDefaultTimeout(8_000);
    await P.setViewportSize({ width: 1280, height: 800 });

    // The chosen one is filled, and readable in every colour and theme.
    const readable = async (selector, chosen, what) => {
      const bad = [];
      for (const theme of ["light", "dark"])
        for (const tone of TONES) {
          await setLook(P, theme, tone);
          await settled(P);
          const same = await P.locator(`${selector} ${chosen}`)
            .first()
            .evaluate((el) => {
              const probe = document.createElement("i");
              probe.style.background = "var(--accent-soft)";
              el.append(probe);
              const want = getComputedStyle(probe).backgroundColor;
              probe.remove();
              return getComputedStyle(el).backgroundColor === want;
            });
          if (!same) bad.push(`${theme} ${tone}: not filled`);
          for (const v of await axeViolations(P, selector))
            bad.push(`${theme} ${tone}: ${JSON.stringify(v)}`);
        }
      await setLook(P, "light", "violet");
      t.expect(bad.length === 0, `${what}: ${bad.join("; ") || "readable"}`);
    };

    await P.goto(APP + t.channelUrl());
    await P.locator("aside.members button.member").last().click();
    const card = P.locator(".menu").last();
    await card.getByRole("button", { name: "Block" }).waitFor();
    const bare = await card
      .locator("button")
      .evaluateAll((all) =>
        all.filter((b) => !b.querySelector("svg")).map((b) => b.textContent),
      );
    t.expect(bare.length === 0, `rows without an icon: ${bare.join() || "no"}`);
    await P.keyboard.press("Escape");

    await P.getByRole("button", { name: /inbox/i }).first().click();
    await readable(".inbox-kinds", "button[aria-pressed='true']", "inbox");

    const settings = P.getByRole("dialog").last();
    await P.locator(".community-header .community-name").click();
    await P.getByRole("button", { name: "Community settings" }).click();
    await settings.locator("nav button", { hasText: "Reports" }).click();
    await readable(".report-tabs", "label.on", "reports");

    // A form taller than the window: its buttons are in sight at once.
    for (const height of [800, 560]) {
      await P.setViewportSize({ width: 1280, height });
      await P.goto(APP + `/c/${t.community.id}`);
      await P.getByRole("button", { name: /^Events/ }).click();
      await P.getByRole("dialog", { name: "Events" })
        .getByRole("button", { name: /New event/ })
        .click();
      const create = P.getByRole("button", { name: "Create event" });
      await create.waitFor();
      const seen = await create.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const m = el.closest(".modal").getBoundingClientRect();
        const at = document.elementFromPoint(
          b.x + b.width / 2,
          b.y + b.height / 2,
        );
        return b.bottom <= m.bottom && el.contains(at);
      });
      t.expect(seen, `"Create event" is in sight at ${height} px`);
      // Nor do the buttons hide the line being written in the last field.
      const last = P.getByRole("dialog").locator("textarea").last();
      await last.focus();
      await P.keyboard.type("one\ntwo\nthree");
      await settled(P);
      const written = await last.evaluate((el) => {
        const foot = document.querySelector(".dialog-actions");
        const pad = parseFloat(getComputedStyle(el).paddingBottom);
        return (
          foot.getBoundingClientRect().top -
          (el.getBoundingClientRect().bottom - pad)
        );
      });
      t.expect(
        written >= -1,
        `the line being written is in sight at ${height} px (${written})`,
      );
      // What went wrong is in sight too, from the top of the form.
      await P.route("**/api/communities/*/events", (r) =>
        r.request().method() === "POST" ? r.abort() : r.continue(),
      );
      await P.getByLabel("Title").fill("Refused");
      await create.click();
      const said = P.locator(".dialog-actions").getByRole("alert");
      await said.waitFor();
      const box = await said.boundingBox();
      t.expect(
        box.y > 0 && box.y + box.height <= height,
        `what went wrong is in sight at ${height} px`,
      );
      await P.unroute("**/api/communities/*/events");
    }

    // The three who may take a community over: side by side, one width.
    await P.setViewportSize({ width: 1280, height: 800 });
    await P.goto(APP + t.channelUrl());
    await P.getByRole("button", { name: /settings/i })
      .last()
      .click();
    await settings.locator("nav button", { hasText: "Account" }).click();
    const picks = P.locator(".hand-over-picks").first();
    await picks.waitFor();
    const boxes = await picks
      .locator("select")
      .evaluateAll((all) =>
        all.map((s) => s.getBoundingClientRect()).map((b) => [b.y, b.width]),
      );
    t.expect(
      boxes.length === 3 &&
        boxes.every(
          ([y, w]) =>
            Math.abs(y - boxes[0][0]) < 1 && Math.abs(w - boxes[0][1]) < 1,
        ),
      `the three choices line up: ${JSON.stringify(boxes)}`,
    );
    t.expect(errors.length === 0, `no page errors: ${errors.join()}`);
  },
};
