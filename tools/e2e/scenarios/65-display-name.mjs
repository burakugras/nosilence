// SPDX-License-Identifier: AGPL-3.0-only
// The display name (ADR 0106): a new account changes it in Settings → Profile;
// a member of its community sees the new name in the members list without a
// reload, and the account's own panel shows it. A fresh account, so the test
// accounts keep their names.
import { APP, freshAccount, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

export default {
  name: "display name",
  async run(t) {
    const { B } = t;
    const n = await freshAccount("rename");
    const N = await signedInPage(B.context().browser(), n, []);
    const c = await freshCommunity(n, t.b, `E2E rename ${Date.now().toString(36)}`);
    const name = `Renamed ${Date.now().toString(36).slice(-4)}`;
    try {
      await B.goto(APP + t.channelUrl(c));
      const members = B.getByRole("complementary", { name: "Members" });
      await members.getByRole("button", { name: new RegExp(`^${n.user.display_name}\\b`) }).waitFor({
        timeout: 10_000,
      });

      await N.goto(`${APP}/settings`);
      const settings = N.getByRole("dialog");
      await settings.getByRole("button", { name: "Profile", exact: true }).click();
      await settings.getByLabel("The name others see").fill(name);
      await settings.getByRole("button", { name: "Save name" }).click();
      await settings
        .getByText("Saved. Your friends and communities see the new name.")
        .waitFor({ timeout: 10_000 });
      await settings.locator(".profile-card").getByText(name, { exact: true }).waitFor();
      t.expect(true, "the name is saved and the profile card shows it");

      await members.getByRole("button", { name: new RegExp(`^${name}\\b`) }).waitFor({
        timeout: 10_000,
      });
      t.expect(true, "a member sees the new name in the members list, live");

      await N.keyboard.press("Escape");
      await N.locator(".user-panel").getByText(name, { exact: true }).waitFor({ timeout: 5_000 });
      t.expect(true, "the account's own panel shows the new name");
    } finally {
      await N.close();
    }
  },
};
