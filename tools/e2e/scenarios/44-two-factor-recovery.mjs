// SPDX-License-Identifier: AGPL-3.0-only
// Lost authenticator and recovery codes (ADR 0062). An account with two-step
// verification on stays signed in on one browser. A second browser signs in
// with the password, says both are lost and gets a link by email; opening it
// starts the 3-day wait; signing in again shows it on the code step. The
// signed-in browser shows the request on its page at once and cancels it from
// Settings > Security. Three sign-ins in all (five a minute per account).
// Finishing after the wait is covered by the server's tests. Two-step
// verification is turned off at the end, whatever happens.
import { APP, PHOENIX, call, freshAccount } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { base32, totp } from "../lib/totp.mjs";

const mails = async () =>
  (await (await fetch(`${PHOENIX}/dev/mailbox/json`)).json()).data;

/** The token in the newest email to `to` whose body has `path`, not in `seen`. */
async function linkFrom(to, path, seen) {
  for (let i = 0; i < 40; i++) {
    const mail = (await mails()).find(
      (m) =>
        JSON.stringify(m.to).includes(to) &&
        m.text_body.includes(path) &&
        !seen.has(m.text_body),
    );
    if (mail)
      return new RegExp(`${path}\\?token=([\\w-]+)`).exec(mail.text_body)[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email with ${path} for ${to}`);
}

async function signInWithPassword(page, me) {
  await page.goto(`${APP}/login`);
  await page.getByLabel("Email").fill(me.email);
  await page.getByLabel("Password", { exact: true }).fill(me.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: "Two-step verification" })
    .waitFor({ timeout: 20_000 });
}

export default {
  name: "two-factor recovery",
  async run(t) {
    const browser = t.A.context().browser();
    const errors = [];
    // Its own account each run: the recovery email counts against the
    // address's few emails an hour.
    const me = await freshAccount("tfr");
    const first = await signedInPage(browser, me, errors);
    let secret;

    try {
      // Turned on through the API, as Settings does (scenario 42 covers that page).
      const setup = await call("/api/account/two-factor/setup", {
        method: "POST",
        cookie: me.cookie,
      });
      secret = base32(setup.secret);
      await call("/api/account/two-factor", {
        method: "POST",
        cookie: me.cookie,
        body: { setup: setup.setup, code: totp(secret) },
      });

      // A second browser: the password, then "Lost both?".
      const ctx = await browser.newContext({
        locale: "en-US",
        viewport: { width: 1280, height: 900 },
      });
      const second = await ctx.newPage();
      second.on("pageerror", (e) => errors.push(`second: ${e.message}`));
      await signInWithPassword(second, me);
      await second.getByRole("button", { name: "Lost both?" }).click();
      await second
        .getByRole("heading", { name: "Lost your authenticator?" })
        .waitFor();
      await second.screenshot({ path: `${t.results}/recovery-ask.png` });
      await second.setViewportSize({ width: 1920, height: 1080 });
      await second.screenshot({ path: `${t.results}/recovery-ask-wide.png` });
      await second.setViewportSize({ width: 1280, height: 900 });

      const seen = new Set((await mails()).map((m) => m.text_body));
      await second.getByRole("button", { name: "Email me a link" }).click();
      await second.getByText("Check your email.").waitFor();
      const start = await linkFrom(me.email, "/recover-two-factor", seen);

      // The link starts the wait only when its button is pressed.
      await second.goto(`${APP}/recover-two-factor?token=${start}`);
      await second
        .getByRole("button", { name: "Start the waiting time" })
        .click();
      await second.getByText("The waiting time started.").waitFor();
      t.expect(true, "the emailed link starts the 3-day wait");
      await second.screenshot({ path: `${t.results}/recovery-started.png` });

      // The signed-in browser shows it at once, on whatever page is open.
      const notice = first.getByRole("region", { name: "Account security" });
      await notice.waitFor({ timeout: 10_000 });
      t.expect(true, "the signed-in device is warned at once");
      await first.screenshot({ path: `${t.results}/recovery-notice.png` });
      await first.setViewportSize({ width: 1920, height: 1080 });
      await first.screenshot({ path: `${t.results}/recovery-notice-wide.png` });
      await first.setViewportSize({ width: 1280, height: 900 });

      // Signing in again shows the waiting request on the code step.
      await signInWithPassword(second, me);
      await second
        .getByText("A request to turn off two-step verification is waiting.")
        .waitFor();
      await second.screenshot({ path: `${t.results}/recovery-waiting.png` });

      // Cancelled from Settings > Security: the warning goes everywhere.
      await notice.getByRole("button", { name: "Review in Settings" }).click();
      const settings = first.getByRole("dialog", { name: "Settings" });
      const request = settings.getByRole("group", {
        name: "Request to turn it off",
      });
      await request.waitFor({ timeout: 5_000 });
      await first.screenshot({ path: `${t.results}/recovery-settings.png` });
      await request.getByRole("button", { name: "Cancel the request" }).click();
      await request.waitFor({ state: "detached", timeout: 5_000 });
      await first.keyboard.press("Escape");
      await notice.waitFor({ state: "detached", timeout: 5_000 });
      t.expect(true, "cancelling removes the request and the warning");

      const status = await call("/api/account/two-factor", {
        cookie: me.cookie,
      });
      t.expect(
        status.enabled && status.recovery_at === null,
        "no waiting request after it was cancelled; it stays on",
      );
      await ctx.close();
    } finally {
      // Never leave it on for the next run.
      if (secret && me.cookie)
        await call("/api/account/two-factor/disable", {
          method: "POST",
          cookie: me.cookie,
          body: { code: totp(secret, Math.floor(Date.now() / 30_000) + 1) },
        }).catch(() => {});
      await first.context().close();
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
  },
};
