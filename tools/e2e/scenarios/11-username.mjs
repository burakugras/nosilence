// SPDX-License-Identifier: AGPL-3.0-only
// A username changes at most once a week (ADR 0015). The accounts are reused,
// so a run either makes the week's change (and the next is refused) or finds
// it already made and sees the date it opens again.
import { APP, api, call } from "../lib/api.mjs";

export default {
  name: "username",
  async run(t) {
    const { A } = t;
    let { user } = await call("/api/me", { cookie: t.a.cookie });
    if (!user.username_changeable_at) {
      const next =
        `${user.username.replace(/_\d$/, "")}_${Math.floor(Math.random() * 10)}`.slice(
          0,
          32,
        );
      const changed = await api("/api/me/username", {
        method: "PUT",
        cookie: t.a.cookie,
        body: { username: next },
      });
      t.expect(
        changed.status === 200,
        `the first change of the week works (${changed.status})`,
      );
      user = (await call("/api/me", { cookie: t.a.cookie })).user;
      t.a.user = user;
      t.log(`changed to @${user.username}`);
    }
    const again = await api("/api/me/username", {
      method: "PUT",
      cookie: t.a.cookie,
      body: { username: `${user.username.slice(0, 28)}_x` },
    });
    t.expect(
      again.status >= 400 && again.status < 500,
      `a second change in the week is refused (${again.status})`,
    );

    // The settings say when it opens again, and the button is off.
    await A.goto(`${APP}/settings`);
    const dialog = A.getByRole("dialog");
    await dialog.getByRole("button", { name: "Username and privacy" }).click();
    await dialog
      .getByText(/You can change your username again on /)
      .waitFor({ timeout: 5000 });
    await dialog
      .getByRole("textbox", { name: "Username", exact: true })
      .fill(`${user.username.slice(0, 28)}_y`);
    t.expect(
      await dialog
        .getByRole("button", { name: "Change username" })
        .isDisabled(),
      "Change username is off until then",
    );
    await A.keyboard.press("Escape");
  },
};
