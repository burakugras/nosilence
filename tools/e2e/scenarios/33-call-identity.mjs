// SPDX-License-Identifier: AGPL-3.0-only
// Call identity (ADR 0050): A's device holds the identity; a second device
// signed in with the password gets it from the vault. A device without it
// (its copy removed, as after a password reset) is unconfirmed until A's
// first device confirms it: both show the same seven emoji, A says they
// match, and the identity moves over without the server seeing it.
import { APP } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

async function identitySettings(page) {
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("button", { name: "Call identity" }).click();
  return settings.getByRole("region", { name: "Call identity" });
}

export default {
  name: "call identity",
  async run(t) {
    const { A } = t;
    await A.goto(`${APP}/`);
    const first = await identitySettings(A);
    await first
      .getByText("This device is confirmed.")
      .waitFor({ timeout: 15_000 });
    t.expect(true, "A's first device holds the call identity");
    await A.keyboard.press("Escape");

    // A second device, signed in with the password: confirmed from the vault.
    const errors = [];
    const second = await signedInPage(A.context().browser(), t.a, errors);
    let section = await identitySettings(second);
    await section
      .getByText("This device is confirmed.")
      .waitFor({ timeout: 15_000 });
    t.expect(true, "a password sign-in brings the identity from the vault");

    // Its copy removed (as after a password reset): unconfirmed.
    const userId = t.a.user.id;
    await second.evaluate(
      (id) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("nosilence-keys", 1);
          open.onsuccess = () => {
            const store = open.result
              .transaction("account", "readwrite")
              .objectStore("account");
            const get = store.get(id);
            get.onsuccess = () => {
              const { identity: _gone, ...rest } = get.result;
              store.put(rest, id).onsuccess = resolve;
            };
            get.onerror = reject;
          };
          open.onerror = reject;
        }),
      userId,
    );
    await second.reload();
    section = await identitySettings(second);
    await section
      .getByText(/This device is not confirmed yet/)
      .waitFor({ timeout: 15_000 });

    // Pairing: the second device asks, A's first device answers.
    await section
      .getByRole("button", { name: "Confirm from another device" })
      .click();
    const ask = A.getByRole("dialog", { name: "Confirm a new device" });
    await ask.waitFor({ timeout: 15_000 });

    // The new device is loaded again and asks anew: the request A sees is now
    // that one, and the one before does not stand in its way (ADR 0208).
    await second.reload();
    section = await identitySettings(second);
    await section
      .getByRole("button", { name: "Confirm from another device" })
      .click();
    await second.waitForTimeout(1_000);
    await ask.getByRole("button", { name: "Go on" }).click();
    const newEmoji = section.getByRole("list");
    const oldEmoji = ask.getByRole("list");
    await newEmoji.waitFor({ timeout: 15_000 });
    await oldEmoji.waitFor({ timeout: 15_000 });
    const shown = await newEmoji.getAttribute("aria-label");
    t.expect(
      shown && shown === (await oldEmoji.getAttribute("aria-label")),
      `both devices show the same emoji (${shown})`,
    );
    await second.screenshot({ path: `${t.results}/identity-new-device.png` });
    await A.screenshot({ path: `${t.results}/identity-confirm.png` });
    await A.emulateMedia({ colorScheme: "dark" });
    await A.screenshot({ path: `${t.results}/identity-confirm-dark.png` });
    await A.emulateMedia({ colorScheme: null });

    await ask.getByRole("button", { name: "They match" }).click();
    await section
      .getByText(/^Confirmed\. This device now proves/)
      .waitFor({ timeout: 15_000 });
    await ask.getByRole("button", { name: "Done" }).click();
    t.expect(true, "the identity moved to the new device after A confirmed");

    // It kept it: confirmed after a reload too.
    await second.reload();
    section = await identitySettings(second);
    await section
      .getByText("This device is confirmed.")
      .waitFor({ timeout: 15_000 });
    t.expect(
      errors.length === 0,
      `no page errors on the second device ${errors.join("; ")}`,
    );
    await second.context().close();
  },
};
