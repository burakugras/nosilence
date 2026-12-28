// SPDX-License-Identifier: AGPL-3.0-only
// The app's language (ADR 0084). A new account takes the device's language
// (English here: the test browser is en-US). Settings > Language switches to Türkçe at once and keeps it on the
// account: a second browser opens in Turkish, and after signing out the
// sign-in screen stays in Turkish on that device.
import { APP, call, freshAccount } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

export default {
  name: "language",
  async run(t) {
    const browser = t.A.context().browser();
    const errors = [];
    const me = await freshAccount("lang");
    const locale = async () =>
      (await call("/api/me", { cookie: me.cookie })).user.locale;

    const first = await signedInPage(browser, me, errors);
    await t.until(
      async () => (await locale()) === "en",
      "a new account takes the device's language",
    );

    await first.getByRole("button", { name: "Settings" }).click();
    let settings = first.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("button", { name: "Language" }).click();
    await settings.locator("label", { hasText: "Türkçe" }).click();
    settings = first.getByRole("dialog", { name: "Ayarlar" });
    await settings
      .getByRole("heading", { name: "Dil" })
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await first.evaluate(() => document.documentElement.lang)) === "tr",
      "the page says it is in Turkish",
    );
    await t.until(
      async () => (await locale()) === "tr",
      "the account keeps Türkçe",
    );
    await settings.screenshot({ path: `${t.results}/language-tr.png` });

    // Another browser, nothing on the device: the account's language.
    const second = await signedInPage(browser, me, errors);
    await second.getByRole("button", { name: "Ayarlar" }).click();
    const there = second.getByRole("dialog", { name: "Ayarlar" });
    await there.waitFor({ timeout: 10_000 });
    t.expect(true, "a second browser opens in Turkish");

    // Signed out, this device remembers: the sign-in screen in Turkish.
    await there.getByRole("button", { name: "Hesap" }).click();
    await there.getByRole("button", { name: "Çıkış yap" }).click();
    await second
      .getByRole("heading", { name: "Giriş yap" })
      .waitFor({ timeout: 10_000 });
    await second.screenshot({ path: `${t.results}/sign-in-tr.png` });
    t.expect(true, "signed out, the sign-in screen stays in Turkish");

    await second.goto(`${APP}/register`);
    await second.getByRole("heading", { name: "Hesap oluştur" }).waitFor();
    await second.getByRole("button", { name: "Hesap oluştur" }).click();
    await second.getByText("E-postanı gir.").waitFor();
    t.expect(true, "the form's checks speak Turkish too");

    // Russian headings: Golos Text, fetched only once such letters show (ADR 0167).
    const golos = () =>
      first.evaluate(() =>
        [...document.fonts]
          .filter((f) => f.family.includes("Golos") && f.status === "loaded")
          .map((f) => f.weight),
      );
    t.expect((await golos()).length === 0, "not fetched for other languages");
    await settings.locator("label", { hasText: "Русский" }).click();
    await first.getByRole("heading", { name: "Язык" }).waitFor();
    await t.until(
      async () => (await golos()).includes("700"),
      "Russian headings are in Golos Text",
    );

    t.expect(errors.length === 0, `no page errors: ${errors.join(" | ")}`);
    await first.context().close();
    await second.context().close();
  },
};
