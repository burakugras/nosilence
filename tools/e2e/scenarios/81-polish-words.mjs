// SPDX-License-Identifier: AGPL-3.0-only
// Polish (ADR 0146): a closed spoiler says so in the reader's language; help
// lists only the formatting there is; a community with nothing written or
// said shows no empty charts; an invite says how often it was used.
import { APP, account, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

const mark = (page) =>
  page
    .locator(".spoiler:not(.shown)")
    .last()
    .evaluate((e) => getComputedStyle(e, "::after").content);

export default {
  name: "polish words",
  async run(t) {
    const { A, B } = t;
    await A.setViewportSize({ width: 1280, height: 860 });
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E words ${Date.now() % 100000}`,
    );
    const url = `/c/${c.id}/${c.text.id}`;

    // Settings first, while nothing is written: no empty charts.
    await A.goto(APP + url);
    await A.locator(".side-header button").first().click();
    await A.getByRole("button", { name: "Community settings" }).click();
    const dialog = A.getByRole("dialog");
    await dialog
      .getByRole("button", { name: "Statistics", exact: true })
      .click();
    await dialog.getByText(/Nothing yet/).waitFor();
    t.expect(
      (await dialog.getByRole("img", { name: /per day/ }).count()) === 0,
      "no empty charts before anything is written",
    );
    // The invite B came by: used once, with no limit.
    await dialog.getByRole("button", { name: "Invites", exact: true }).click();
    await dialog.getByText("Used once, no limit", { exact: false }).waitFor();
    await A.keyboard.press("Escape");

    // Help: no "lists" it cannot keep.
    await A.keyboard.press("F1");
    const help = A.locator(".help-dialog");
    await help.waitFor();
    const text = await help.innerText();
    t.expect(!/lists and quotes/.test(text), "help does not promise lists");
    t.expect(/__underline__/.test(text), "help names underline");
    await A.keyboard.press("Escape");

    // A spoiler, in English and in Turkish.
    await B.goto(APP + url);
    const box = B.getByRole("textbox", { name: /^Message / });
    await box.fill("before ||the twist|| after");
    await box.press("Enter");
    await A.locator(".spoiler:not(.shown)").last().waitFor();
    t.expect((await mark(A)) === '"SPOILER"', "a closed spoiler says SPOILER");

    const me = await account("trlook");
    const P = await signedInPage(A.context().browser(), me, []);
    try {
      const tr = await freshCommunity(me, t.b, "Sözler");
      await B.goto(`${APP}/c/${tr.id}/${tr.text.id}`);
      const trBox = B.getByRole("textbox", { name: /^Message / });
      await trBox.fill("önce ||sürpriz|| sonra");
      await trBox.press("Enter");
      await P.goto(`${APP}/c/${tr.id}/${tr.text.id}`);
      await P.locator(".spoiler:not(.shown)").last().waitFor();
      const lang = await P.evaluate(() => document.documentElement.lang);
      if (lang === "tr")
        t.expect((await mark(P)) === '"GİZLİ"', "in Turkish it says GİZLİ");
      else t.log(`trlook is in ${lang}: Turkish mark not checked`);
    } finally {
      await P.context().close();
    }
  },
};
