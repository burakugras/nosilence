// SPDX-License-Identifier: AGPL-3.0-only
// A browser that keeps nothing for the site (site data blocked, ADR 0189):
// signing in, reading, writing and reloading work all the same.
import { APP } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

export default {
  name: "nothing kept",
  async run(t) {
    const errors = [];
    const refuse = (ctx) =>
      ctx.addInitScript(() => {
        const no = () => {
          throw new DOMException("denied", "SecurityError");
        };
        for (const name of ["localStorage", "sessionStorage", "indexedDB"])
          Object.defineProperty(window, name, { get: no });
      });
    const page = await signedInPage(
      t.A.context().browser(),
      { ...t.a },
      errors,
      refuse,
    );
    try {
      await page.goto(APP + t.channelUrl());
      const box = page.getByRole("textbox", { name: /^Message / });
      await box.waitFor({ timeout: 15_000 });
      const text = `nothing kept ${Date.now()}`;
      await box.fill(text);
      await box.press("Enter");
      // B gets it, and A sees who is here: the live connection is up as well.
      await t.B.goto(APP + t.channelUrl());
      await t.B.getByText(text).waitFor({ timeout: 10_000 });
      await page.getByText(/^Online — [1-9]/i).waitFor({ timeout: 10_000 });
      t.expect(true, "a message goes out, and the page is live");
      await page.reload();
      await page.getByText(text).waitFor({ timeout: 15_000 });
      t.expect(true, "after a reload it opens again");
      t.expect(errors.length === 0, `no page errors (${errors.join("; ")})`);
    } finally {
      await page.screenshot({ path: `${t.results}/nothing-kept.png` });
      await page.context().close();
    }
  },
};
