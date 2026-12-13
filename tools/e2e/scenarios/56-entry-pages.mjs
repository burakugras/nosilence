// SPDX-License-Identifier: AGPL-3.0-only
// The ways in (ADR 0077): an invite shows its community before signing in,
// and still opens after signing up or in; an unknown address says so; an
// empty events list puts its button under the message.
import { APP, call, freshCommunity } from "../lib/api.mjs";

export default {
  name: "entry pages",
  async run(t) {
    const { A } = t;
    const created = await call(`/api/communities/${t.community.id}/invites`, {
      method: "POST",
      body: {},
      cookie: t.a.cookie,
    });
    const token = new URL(created.url).searchParams.get("token");

    // Signed out: the card names the community.
    const ctx = await A.context()
      .browser()
      .newContext({
        locale: "en-US",
        viewport: { width: 1280, height: 900 },
      });
    try {
      const O = await ctx.newPage();
      await O.goto(`${APP}/invite?token=${encodeURIComponent(token)}`);
      const card = O.getByRole("heading", {
        name: `You are invited to ${t.community.name}`,
      });
      await card.waitFor({ timeout: 10_000 });
      t.expect(
        await O.getByText("Sign in or create an account to join.").isVisible(),
        "the card says how to join",
      );

      // It stays while they move between signing up and signing in.
      await O.getByRole("link", { name: "Create an account" }).click();
      await O.getByRole("heading", { name: "Create an account" }).waitFor();
      t.expect(await card.isVisible(), "the card stays on the sign-up page");
      await O.getByRole("link", { name: "Sign in" }).click();
      await O.getByLabel("Email").fill(t.b.email);
      await O.getByLabel("Password", { exact: true }).fill(t.b.password);
      await O.getByRole("button", { name: "Sign in", exact: true }).click();

      // Signed in, the invite opens with the choice.
      await O.getByRole("button", {
        name: `Join ${t.community.name}`,
      }).waitFor({ timeout: 20_000 });
      t.expect(
        new URL(O.url()).searchParams.get("token") === token,
        "the kept invite opened after signing in",
      );
    } finally {
      await ctx.close();
    }

    // An unknown address.
    await A.goto(`${APP}/nowhere/at/all`);
    await A.getByText("Nothing lives at this address.").waitFor({
      timeout: 10_000,
    });
    await A.getByRole("link", { name: "Go to Catch up" }).click();
    await A.getByRole("heading", { name: "Catch up" }).waitFor();

    // No events yet: the button under the message.
    const quiet = await freshCommunity(t.a, t.b, `E2E quiet ${Date.now()}`);
    await A.goto(`${APP}/c/${quiet.id}/${quiet.text.id}`);
    await A.getByRole("button", { name: /^Events/ })
      .first()
      .click();
    const dialog = A.getByRole("dialog", { name: "Events" });
    await dialog.waitFor();
    t.expect(
      (await dialog.locator(".empty-state .events-new").count()) === 1,
      "with no events, New event sits under the message",
    );
    await A.keyboard.press("Escape");
  },
};
