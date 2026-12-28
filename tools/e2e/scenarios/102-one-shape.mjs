// SPDX-License-Identifier: AGPL-3.0-only
// One shape again (ADR 0176): labels are equally near their fields, the parts
// of a settings page have one kind of heading, the channel list and the lobby
// keep the page's edges, a person's band fills its width.
import { APP } from "../lib/api.mjs";
import { axeViolations } from "../lib/a11y.mjs";
import { settled } from "../lib/ui.mjs";

const open = async (page, dialog, name) => {
  await dialog
    .locator("nav")
    .getByRole("button", { name, exact: true })
    .click();
  await dialog.getByRole("heading", { name, level: 2 }).waitFor();
  await settled(page);
};

/** How far each field is below its label's words, in whole pixels. */
const gaps = (dialog) =>
  dialog.evaluate((d) =>
    [
      ...d.querySelectorAll(
        ".stack-form :is(input:not([type=checkbox], [type=radio], [type=range]), select)",
      ),
    ]
      .filter((f) => f.labels?.length && f.getBoundingClientRect().width > 0)
      .map((f) => {
        const words = document.createRange();
        words.selectNodeContents(f.labels[0]);
        const text = f.labels[0].contains(f)
          ? f.labels[0].firstChild
          : f.labels[0];
        words.selectNodeContents(text);
        return Math.round(
          f.getBoundingClientRect().top - words.getBoundingClientRect().bottom,
        );
      }),
  );

export default {
  name: "one shape",
  async run(t) {
    const { A } = t;
    const c = t.community;
    await A.setViewportSize({ width: 1440, height: 900 });
    await A.goto(`${APP}/c/${c.id}`);

    // The lobby has Home's inset.
    const inset = await A.locator(".main-scroll").evaluate((m) => {
      const name = m.querySelector(".lobby-name").getBoundingClientRect();
      const list = m.querySelector(".lobby-rooms h2").getBoundingClientRect();
      const x = m.getBoundingClientRect().x;
      return [name.x - x, list.x - x].map(Math.round);
    });
    t.expect(
      inset.every((x) => x === 32),
      `the lobby keeps the page's inset (${inset})`,
    );

    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const community = A.getByRole("dialog").last();
    await open(A, community, "Channels");
    const edges = await community.evaluate((d) => {
      const at = (s) => d.querySelector(s).getBoundingClientRect();
      const [words, row] = [at("h2 + p"), at(".channel-row")];
      return [row.left - words.left, row.right - words.right].map(Math.abs);
    });
    t.expect(
      edges.every((e) => e <= 1),
      `the channel list keeps the words' edges (${edges})`,
    );
    const near = {};
    for (const name of ["Channels", "Invites", "Webhooks", "Ownership"]) {
      await open(A, community, name);
      near[name] = await gaps(community);
    }
    await A.keyboard.press("Escape");

    await A.getByRole("button", { name: "Settings" }).click();
    const settings = A.getByRole("dialog", { name: "Settings" });
    for (const name of ["Voice and video", "Security"]) {
      await open(A, settings, name);
      near[name] = await gaps(settings);
    }
    const all = Object.values(near).flat();
    t.expect(
      all.length > 8 && Math.max(...all) - Math.min(...all) <= 2,
      `labels are equally near their fields (${JSON.stringify(near)})`,
    );

    await open(A, settings, "Username and privacy");
    await settings.locator("label", { hasText: /^Username$/ }).waitFor();
    for (const name of ["Appearance", "Voice and video", "Notifications"]) {
      await open(A, settings, name);
      const capitals = await settings
        .locator("section :is(legend, h3)")
        .evaluateAll(
          (all) =>
            all.filter((e) => getComputedStyle(e).textTransform !== "none")
              .length,
        );
      t.expect(capitals === 0, `one kind of heading in ${name}`);
    }
    const bad = await axeViolations(A, "[role=dialog]");
    t.expect(bad.length === 0, `accessible: ${bad}`);

    // The band is one repeating pattern over its whole width (the same one as
    // at a conversation's start).
    await open(A, settings, "Profile");
    const band = settings.locator(".profile-card-banner");
    await band.waitFor();
    const covers = await band.evaluate((svg) => {
      const fill = svg.querySelector(":scope > rect");
      const id = fill.getAttribute("fill").slice(5, -1);
      return (
        svg.querySelector(`#${id}`)?.tagName === "pattern" &&
        fill.getBoundingClientRect().width >= svg.getBoundingClientRect().width
      );
    });
    t.expect(covers, "the band is full to its right end");
    await A.keyboard.press("Escape");
  },
};
