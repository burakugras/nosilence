// SPDX-License-Identifier: AGPL-3.0-only
// The app in Turkish (ADR 0141): an account of its own, in Türkçe, so the
// other scenarios keep English. The composer of a thread and of a direct
// conversation say what they are; the new channel form names the channel
// kind in Turkish; the voice panel says "Sese bağlandın"; the statistics
// leave out a nought; the username button fits beside its field; the add
// category button has the size of every other button.
import {
  APP,
  account,
  directConversation,
  freshCommunity,
} from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say, messageAction } from "../lib/ui.mjs";

export default {
  name: "turkish",
  async run(t) {
    const browser = t.A.context().browser();
    const errors = [];
    const me = await account("trlook");
    const P = await signedInPage(browser, me, errors);
    try {
      await P.setViewportSize({ width: 1280, height: 860 });
      const c = await freshCommunity(me, t.b, "Oyun gecesi");
      const url = `${APP}/c/${c.id}/${c.text.id}`;
      await P.goto(url);
      // The account's language comes with its settings: wait for it, briefly.
      await P.waitForFunction(
        () => document.documentElement.lang === "tr",
        null,
        { timeout: 3_000 },
      ).catch(() => {});
      if ((await P.evaluate(() => document.documentElement.lang)) !== "tr") {
        await P.getByRole("button", { name: "Settings" }).click();
        const s = P.getByRole("dialog", { name: "Settings" });
        await s.getByRole("button", { name: "Language" }).click();
        await s.locator("label", { hasText: "Türkçe" }).click();
        await P.getByRole("dialog", { name: "Ayarlar" }).waitFor();
        await P.keyboard.press("Escape");
      }

      t.log("thread");
      // A thread's composer.
      await t.B.goto(url);
      await say(t.B, "Bu akşam oyun var, kim geliyor?");
      const row = P.locator("li[data-message-id]", {
        hasText: "kim geliyor",
      }).last();
      await row.waitFor({ timeout: 10_000 });
      await messageAction(row, "Başlık aç");
      await P.getByRole("textbox", { name: "Bu başlığa mesaj yaz" }).waitFor({
        timeout: 5_000,
      });
      await P.keyboard.press("Escape");

      t.log("dm");
      // A direct conversation's composer.
      const dm = await directConversation(me, t.b);
      await P.goto(`${APP}/messages/${dm}`);
      await P.getByRole("textbox", {
        name: `Mesaj yaz: ${t.b.user.display_name}`,
      }).waitFor({ timeout: 10_000 });

      t.log("username");
      // The username button beside its field.
      await P.getByRole("button", { name: "Ayarlar" }).click();
      const settings = P.getByRole("dialog", { name: "Ayarlar" });
      await settings
        .getByRole("button", { name: "Kullanıcı adı ve gizlilik" })
        .click();
      const [field, button] = await settings
        .locator(".inline-form")
        .evaluate((f) =>
          [...f.querySelectorAll("input, button")].map((e) =>
            Math.round(e.getBoundingClientRect().top),
          ),
        );
      t.expect(
        Math.abs(field - button) <= 2,
        `the username button is beside its field (${field}, ${button})`,
      );
      await settings.screenshot({ path: `${t.results}/turkish-username.png` });
      await P.keyboard.press("Escape");

      t.log("channels");
      // Community settings: the channel kind and the add category button.
      await P.goto(url);
      await P.locator(".community-header .community-name").click();
      await P.getByRole("button", { name: "Topluluk ayarları" }).click();
      const d = P.getByRole("dialog").last();
      await d
        .locator("ul, nav")
        .first()
        .getByRole("button", { name: "Kanallar", exact: true })
        .click();
      const auto = await d
        .locator("#channel-category option[value=auto]")
        .innerText();
      t.expect(
        auto === "Diğer metin kanallarıyla",
        `the channel kind in Turkish (${auto})`,
      );
      const sizes = await d.evaluate((el) => {
        const add = el.querySelector(".new-category button");
        const other = [...el.querySelectorAll("form button[type=submit]")].find(
          (b) => !b.closest(".new-category"),
        );
        return [
          getComputedStyle(add).fontSize,
          getComputedStyle(other).fontSize,
        ];
      });
      t.expect(
        sizes[0] === sizes[1],
        `the add category button has the usual size (${sizes})`,
      );

      await d.screenshot({ path: `${t.results}/turkish-channels.png` });
      // Statistics: no nought.
      await d
        .locator("ul, nav")
        .first()
        .getByRole("button", { name: "İstatistikler", exact: true })
        .click();
      const note = await d.locator(".stat-tiles > *").first().innerText();
      t.expect(!/[−-]0\b/.test(note), `no "−0" in the members tile (${note})`);
      await P.keyboard.press("Escape");

      t.log("voice");
      // The voice panel.
      await P.locator(".side-list .voice-line .side-item").first().click();
      await P.getByText("Sese bağlandın").first().waitFor({ timeout: 20_000 });
      await P.getByRole("button", { name: "Aramadan ayrıl" }).first().click();
    } catch (e) {
      await P.screenshot({ path: `${t.results}/turkish-P.png` });
      throw e;
    } finally {
      await P.close();
    }
  },
};
