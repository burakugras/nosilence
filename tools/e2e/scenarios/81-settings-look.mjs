// SPDX-License-Identifier: AGPL-3.0-only
// Settings in one shape (ADR 0139): in every section the words run the same
// width and the fields keep the form width; an empty list is the same empty
// box everywhere; the slow mode box has a single line at its foot.
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";

const measure = (page) =>
  page.evaluate(() => {
    const d = [...document.querySelectorAll("[role=dialog]")].pop();
    const words = [...d.querySelectorAll("h2 ~ p.muted, h2 ~ * > p.muted")]
      .map((p) => Math.round(p.getBoundingClientRect().width))
      .filter(Boolean);
    const fields = [
      ...d.querySelectorAll("h2 ~ * input[type=text], h2 ~ * select"),
    ]
      .map((e) => Math.round(e.getBoundingClientRect().width))
      .filter(Boolean);
    return { words: Math.max(0, ...words), fields: Math.max(0, ...fields) };
  });

async function section(page, dialog, name) {
  await dialog
    .locator("ul, nav")
    .first()
    .getByRole("button", { name, exact: true })
    .click();
  await dialog.getByRole("heading", { name, level: 2 }).waitFor();
  await settled(page);
  return measure(page);
}

export default {
  name: "settings look",
  async run(t) {
    const { A } = t;
    const c = t.community;
    await A.setViewportSize({ width: 1280, height: 860 });
    await A.goto(APP + t.channelUrl());
    await A.getByRole("button", { name: "Settings" }).click();
    const settings = A.getByRole("dialog", { name: "Settings" });
    const seen = {};
    for (const name of [
      "Profile",
      "Voice and video",
      "Notifications",
      "Username and privacy",
      "Call identity",
    ]) {
      seen[name] = await section(A, settings, name);
    }
    t.log(JSON.stringify(seen));
    const words = new Set(Object.values(seen).map((s) => s.words));
    t.expect(
      words.size === 1,
      `the words run one width in every section (${[...words]})`,
    );
    const fields = Object.values(seen)
      .map((s) => s.fields)
      .filter(Boolean);
    t.expect(
      fields.every((w) => w <= 420),
      `fields keep the form width (${fields})`,
    );
    await A.keyboard.press("Escape");

    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const community = A.getByRole("dialog").last();
    for (const name of ["Reports", "Webhooks"]) {
      await section(A, community, name);
      await community.locator(".empty-state").waitFor({ timeout: 5_000 });
    }
    await section(A, community, "Auto moderation");
    const foot = await A.evaluate(() => {
      const list = document.querySelector(".slow-mode-list");
      const last = list.lastElementChild;
      return getComputedStyle(last).borderBottomWidth;
    });
    t.expect(
      foot === "0px",
      `the last slow mode row draws no line of its own (${foot})`,
    );
    await A.keyboard.press("Escape");
  },
};
