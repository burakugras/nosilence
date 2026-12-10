// SPDX-License-Identifier: AGPL-3.0-only
// Account security (ADR 0058): two-step verification with an authenticator
// app, and the list of signed-in devices. A separate account turns it on from
// Settings > Security, signs in on a second browser (password, then a code,
// then a recovery code), sees that browser in its devices list and signs it
// out from there; the second browser drops to the sign-in page. Turning it off
// at the end leaves the account as it was, even when a step fails.
import { createHmac } from "node:crypto";
import { APP, account, call } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32(text) {
  let bits = "";
  for (const ch of text.replace(/\s|=/g, "").toUpperCase())
    bits += ALPHABET.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** The authenticator app's code (RFC 6238) for `step` (default: now). */
function totp(secret, step = Math.floor(Date.now() / 30_000)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const at = mac[mac.length - 1] & 0x0f;
  const n = mac.readUInt32BE(at) & 0x7fffffff;
  return String(n % 1_000_000).padStart(6, "0");
}

async function openSecurity(page) {
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("button", { name: "Security" }).click();
  await settings
    .getByRole("heading", { name: "Security" })
    .waitFor({ timeout: 5_000 });
  return settings;
}

export default {
  name: "account security",
  async run(t) {
    const browser = t.A.context().browser();
    const errors = [];
    const me = await account("tfa");
    const first = await signedInPage(browser, me, errors);
    let recovery = [];

    try {
      // Turn it on: a QR code and the key to type, then a first code.
      const settings = await openSecurity(first);
      await settings
        .getByRole("button", { name: "Turn on two-step verification" })
        .click();
      await settings
        .getByRole("img", { name: "QR code for your authenticator app" })
        .waitFor({ timeout: 5_000 });
      await first.setViewportSize({ width: 1280, height: 900 });
      await first.screenshot({ path: `${t.results}/security-setup.png` });
      await first.setViewportSize({ width: 1920, height: 1080 });
      await first.screenshot({ path: `${t.results}/security-setup-wide.png` });
      await first.setViewportSize({ width: 1280, height: 900 });
      const secret = base32(
        await settings.getByLabel("Setup key").textContent(),
      );
      await settings.getByLabel("Code from the app").fill(totp(secret));
      await settings
        .getByRole("button", { name: "Turn on", exact: true })
        .click();
      const list = settings.getByRole("list", { name: "Recovery codes" });
      await list.waitFor({ timeout: 5_000 });
      recovery = (await list.getByRole("listitem").allTextContents()).map((c) =>
        c.trim(),
      );
      t.expect(recovery.length === 10, "ten recovery codes are shown once");
      await first.screenshot({ path: `${t.results}/security-codes.png` });
      await settings.getByRole("button", { name: "I saved them" }).click();
      await settings.getByText("10 recovery codes left.").waitFor();

      // A second browser: the password alone is not enough.
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 900 },
      });
      const second = await ctx.newPage();
      second.on("pageerror", (e) => errors.push(`second: ${e.message}`));
      await second.goto(`${APP}/login`);
      await second.getByLabel("Email").fill(me.email);
      await second.getByLabel("Password", { exact: true }).fill(me.password);
      await second
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await second
        .getByRole("heading", { name: "Two-step verification" })
        .waitFor({ timeout: 20_000 });
      t.expect(
        !(await ctx.cookies()).some((c) => c.name === "_nosilence_session"),
        "no session before the code",
      );
      await second.screenshot({ path: `${t.results}/security-code-step.png` });

      // A wrong code is refused; a recovery code works (once).
      await second.getByLabel("Code").fill("000000");
      await second.getByRole("button", { name: "Verify" }).click();
      await second.getByText("That code is not right.").waitFor();
      await second.getByRole("button", { name: "Use a recovery code" }).click();
      await second.getByLabel("Recovery code").fill(recovery[0]);
      await second.getByRole("button", { name: "Verify" }).click();
      await second
        .getByRole("navigation", { name: "Communities" })
        .waitFor({ timeout: 20_000 });
      t.expect(true, "the password plus a recovery code signs in");

      // The first browser lists both devices and signs the second one out.
      await settings.getByRole("button", { name: "Account" }).click();
      await settings.getByRole("button", { name: "Security" }).click();
      const devices = settings.getByRole("group", {
        name: "Signed-in devices",
      });
      await devices.getByText("This device").waitFor({ timeout: 5_000 });
      await t.until(
        async () => (await devices.getByRole("listitem").count()) >= 2,
        "the second browser shows in the devices list",
      );
      await settings.getByText("9 recovery codes left.").waitFor();
      await first.screenshot({ path: `${t.results}/security-devices.png` });
      await first.setViewportSize({ width: 1920, height: 1080 });
      await first.screenshot({
        path: `${t.results}/security-devices-wide.png`,
      });
      await first.setViewportSize({ width: 1280, height: 900 });

      await devices
        .getByRole("button", { name: "Sign out all other devices" })
        .click();
      await t.until(
        async () => (await devices.getByRole("listitem").count()) === 1,
        "only this device is left",
      );

      // The second browser's next request is refused; a reload shows sign-in.
      await second.reload();
      await second
        .getByRole("button", { name: "Sign in", exact: true })
        .waitFor({ timeout: 10_000 });
      t.expect(true, "a device signed out from the list is signed out");
      await ctx.close();

      // Turning it off needs a code.
      await settings.getByRole("button", { name: "Turn off" }).click();
      await settings.getByLabel("Code").fill(recovery[1]);
      await settings.getByRole("button", { name: "Turn off" }).click();
      await settings
        .getByRole("button", { name: "Turn on two-step verification" })
        .waitFor({ timeout: 5_000 });
      recovery = [];
      t.expect(true, "two-step verification turns off with a code");
    } finally {
      // Never leave it on for the next run.
      if (recovery.length && me.cookie)
        await call("/api/account/two-factor/disable", {
          method: "POST",
          cookie: me.cookie,
          body: { code: recovery.at(-1) },
        }).catch(() => {});
      await first.context().close();
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
  },
};
