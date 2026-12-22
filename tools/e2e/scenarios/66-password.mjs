// SPDX-License-Identifier: AGPL-3.0-only
// A new password from Settings → Security (ADR 0107): a wrong current one is
// said under its field; the right one changes it, signs the other device out
// and keeps this one, and the keys' vault is sealed again with the new
// password (its salt is the account's new one). Then signing in with the new
// password works. A reset link that does not work says so when its page opens.
import { APP, call, freshAccount } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

export default {
  name: "password",
  async run(t) {
    const browser = t.B.context().browser();
    const u = await freshAccount("password");
    const P = await signedInPage(browser, u, []);
    const other = await signedInPage(browser, { ...u, key: "password-other" }, []);
    const next = "a newer e2e password, long enough";
    try {
      await P.goto(`${APP}/settings`);
      const s = P.getByRole("dialog");
      await s.getByRole("button", { name: "Security", exact: true }).click();
      await s.getByLabel("Current password").fill("not the password at all");
      await s.getByLabel(/^New password/).fill(next);
      await s.getByRole("button", { name: "Change password" }).click();
      await s.getByText("That is not your current password.").waitFor({ timeout: 15_000 });
      t.expect(
        (await s.getByLabel("Current password").getAttribute("aria-invalid")) === "true",
        "a wrong current password is said under its field",
      );

      await s.getByLabel("Current password").fill(u.password);
      await s.getByRole("button", { name: "Change password" }).click();
      await s
        .getByText("Password changed. Your other device was signed out.")
        .waitFor({ timeout: 20_000 });
      t.expect(true, "the password changed and the other device was signed out");

      // This device stays signed in; the other one is not.
      t.expect((await call("/api/me", { cookie: u.cookie })).user?.id, "this device stays");
      await other.reload();
      await other.getByRole("button", { name: "Sign in", exact: true }).waitFor({ timeout: 15_000 });
      t.expect(true, "the other device is back at sign-in");

      // The vault is sealed again with the new password.
      const { key_salt } = await call("/api/session/salt", {
        method: "POST",
        body: { email: u.email },
      });
      let sealed = false;
      for (let i = 0; i < 20 && !sealed; i++) {
        const { keys } = await call("/api/me/keys", { cookie: u.cookie });
        sealed = keys?.vault_salt === key_salt;
        if (!sealed) await P.waitForTimeout(500);
      }
      t.expect(sealed, "the keys' vault is sealed with the new password");

      const again = await signedInPage(browser, { ...u, key: "password-new", password: next }, []);
      t.expect(true, "signing in with the new password works");
      await again.close();

      await P.goto(`${APP}/reset-password?token=not-a-real-token`);
      await P.getByRole("alert")
        .filter({ hasText: "This link is invalid or has expired." })
        .waitFor({ timeout: 10_000 });
      await P.getByRole("link", { name: "Ask for a new link" }).waitFor();
      t.expect(true, "a reset link that does not work says so when its page opens");
    } finally {
      await other.close();
      await P.close();
    }
  },
};
