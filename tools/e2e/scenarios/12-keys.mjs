// SPDX-License-Identifier: AGPL-3.0-only
// Account keys (ADR 0029): the password never reaches the server; signing in
// on a new device opens the same keys there; signing out removes them.
import { call } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

/** The keys this browser keeps for `userId` (IndexedDB), as hex. */
const savedKeys = (page, userId) =>
  page.evaluate(
    (userId) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("nosilence-keys", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("account");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const get = req.result
            .transaction("account")
            .objectStore("account")
            .get(userId);
          get.onsuccess = () => {
            const hex = (b) =>
              Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
            const k = get.result;
            resolve(k ? { secret: hex(k.secret), publicKey: hex(k.publicKey) } : null);
          };
        };
      }),
    userId,
  );

export default {
  name: "account keys",
  async run(t) {
    const onFirst = await savedKeys(t.A, t.a.user.id);
    t.expect(onFirst, "A's first browser keeps A's keys");

    // A signs in on a new device; watch what is sent.
    const sent = [];
    const browser = t.A.context().browser();
    const errors = [];
    const device = { ...t.a };
    const page = await signedInPage(browser, device, errors, (ctx) =>
      ctx.on("request", (r) => {
        if (r.url().includes("/api/")) sent.push(r.postData() ?? "");
      }),
    );
    t.expect(sent.length > 0, "the sign-in requests were seen");
    t.expect(
      !sent.some((body) => body.includes(t.a.password)),
      "the password itself is never sent",
    );

    const onSecond = await savedKeys(page, t.a.user.id);
    t.expect(onSecond?.secret === onFirst.secret, "the new device has the same keys");
    // The escrow (ADR 0032): a device that cannot open the vault (a forgotten
    // password, a new device) gets the same keys from the server.
    const { secret } = await call("/api/me/keys/recover", {
      method: "POST",
      cookie: device.cookie,
    });
    t.expect(
      Buffer.from(secret, "base64").toString("hex") === onFirst.secret,
      "the server's escrow gives back the same keys",
    );
    const { keys } = await call("/api/me/keys", { cookie: device.cookie });
    t.expect(keys.has_escrow === true, "the keys are sealed to the escrow");
    const serverPublic = Buffer.from(keys.public_key, "base64").toString("hex");
    t.expect(serverPublic === onSecond.publicKey, "they match the public key on the server");
    t.expect(
      !keys.vault.includes(Buffer.from(onFirst.secret, "hex").toString("base64").slice(0, 20)),
      "the server's vault does not hold the secret in the clear",
    );

    // Signing out removes them from that device only.
    await page.getByRole("button", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("button", { name: "Account" }).click();
    await settings.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 10_000 });
    t.expect((await savedKeys(page, t.a.user.id)) === null, "signing out removed the keys");
    t.expect((await savedKeys(t.A, t.a.user.id))?.secret === onFirst.secret, "A's first browser still has them");
    t.expect(errors.length === 0, `no page errors on the new device: ${errors.join(" | ")}`);
    await page.context().close();
  },
};
