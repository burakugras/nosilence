// SPDX-License-Identifier: AGPL-3.0-only
// Create or join (ADR 0057): the sidebar's "Create or join" opens a window
// like the quick switcher's. A typed name makes a community and opens it; a
// pasted invite link opens that invite instead.
import { APP, call, madeCommunities } from "../lib/api.mjs";

export default {
  name: "create or join",
  async run(t) {
    const { A, B } = t;
    const name = `E2E made ${Date.now() % 100000}`;
    const open = async (page) => {
      await page
        .getByRole("navigation", { name: "Communities" })
        .getByRole("button", { name: "Create or join a community" })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Create or join a community",
      });
      await dialog.waitFor({ timeout: 5_000 });
      return dialog;
    };

    // A makes one by name.
    await A.goto(`${APP}/`);
    const made = await open(A);
    await A.screenshot({ path: `${t.results}/create-join-empty.png` });
    await made.getByRole("textbox").fill(name);
    await made.getByText(`Create “${name}”`).waitFor({ timeout: 5_000 });
    await A.screenshot({ path: `${t.results}/create-join-name.png` });
    await A.keyboard.press("Enter");
    await A.waitForURL(/\/c\/[0-9a-f-]{36}$/, { timeout: 10_000 });
    const id = new URL(A.url()).pathname.split("/")[2];
    madeCommunities.push({ id, cookie: t.a.cookie });
    await A.getByRole("heading", { name, exact: true }).waitFor({
      timeout: 10_000,
    });
    t.expect(true, "a typed name makes the community and opens its lobby");

    // B joins with the link A sends.
    const invite = await call(`/api/communities/${id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    await B.goto(`${APP}/`);
    const join = await open(B);
    await join.getByRole("textbox").fill(invite.url);
    await join.getByText("Open this invite").waitFor({ timeout: 5_000 });
    await B.keyboard.press("Enter");
    await B.getByRole("button", { name: `Join ${name}` }).click();
    await B.waitForURL(new RegExp(`/c/${id}`), { timeout: 10_000 });
    t.expect(true, "a pasted invite link opens the invite and joins");

    // Escape closes it.
    await open(B);
    await B.keyboard.press("Escape");
    await B.getByRole("dialog", { name: "Create or join a community" }).waitFor(
      {
        state: "detached",
        timeout: 5_000,
      },
    );
    t.expect(true, "Escape closes it");
  },
};
