// SPDX-License-Identifier: AGPL-3.0-only
// A richer profile card (ADR 0160): the pattern and colour chosen show on the
// user's own card and at once for others; "About me" shows on the card others
// open; both can be taken back.
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say, settled } from "../lib/ui.mjs";

export default {
  name: "profile card",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const c = await freshCommunity(t.a, t.b, `E2E profile ${tag}`);
    const mine = (path, body) =>
      call(path, { method: "PUT", cookie: t.a.cookie, body });
    await mine("/api/me/look", { look: null });
    await mine("/api/me/bio", { bio: "" });
    try {
      for (const p of [A, B]) {
        await p.goto(APP + t.channelUrl(c));
        await settled(p);
      }
      await say(A, `hello ${tag}`);
      const row = B.getByRole("list", { name: "Messages" }).locator("li", {
        hasText: `hello ${tag}`,
      });
      await row.waitFor({ timeout: 15_000 });
      const name = row.getByRole("button", { name: t.a.user.display_name });
      const card = B.getByRole("dialog", { name: t.a.user.display_name });
      const openCard = async () => {
        await name.click();
        await card.waitFor();
      };
      const band = () => card.locator(".person-card-band").innerHTML();
      await openCard();
      const before = await band();
      t.expect(
        (await card.getByText("About me").count()) === 0,
        "no empty About me on the card",
      );

      await A.getByRole("button", { name: "Settings", exact: true }).click();
      const settings = A.getByRole("dialog", { name: "Settings" });
      await settings
        .getByRole("button", { name: "Profile", exact: true })
        .click();
      const choose = (group, option) =>
        settings
          .getByRole("radiogroup", { name: group })
          .getByRole("radio", { name: option })
          .check({ force: true });
      // Two at once: whatever the id gives, the look changes.
      await choose("Pattern", "Ring");
      await choose("Colour", "Mint");
      await t.until(
        async () => (await band()) !== before,
        "an open card takes the look at once",
      );
      await t.until(async () => {
        const { user } = await call("/api/me", { cookie: t.a.cookie });
        return user.look === "ring.mint";
      }, "the last choice is the one kept");

      const box = settings.getByRole("textbox", { name: "About me" });
      await box.fill(`Games at night.\nGuitar at weekends. ${tag}`);
      await settings.getByRole("button", { name: "Save about me" }).click();
      await settings.getByText("Saved. It is on your card.").waitFor();
      t.expect(
        (await settings.locator(".profile-card-bio").textContent()).includes(
          tag,
        ),
        "the settings' own card shows the words",
      );

      await B.keyboard.press("Escape");
      await card.waitFor({ state: "detached" });
      await openCard();
      await card.getByText(`Guitar at weekends. ${tag}`).waitFor();

      for (const theme of ["light", "dark"]) {
        for (const p of [A, B]) {
          await setLook(p, theme, "violet");
          const flaws = await axeViolations(p);
          t.expect(flaws.length === 0, `axe ${theme}: ${flaws.join("\n")}`);
        }
        await settings.locator(".profile-card").scrollIntoViewIfNeeded();
        await A.screenshot({
          path: `${t.results}/profile-card-settings-${theme}.png`,
        });
        await box.scrollIntoViewIfNeeded();
        await A.screenshot({
          path: `${t.results}/profile-card-about-${theme}.png`,
        });
        await B.screenshot({ path: `${t.results}/profile-card-${theme}.png` });
      }

      // After a reload the look comes with the lists of people.
      await B.reload();
      await row.waitFor({ timeout: 15_000 });
      await openCard();
      const chosen = await band();
      t.expect(chosen !== before, "the look is there after a reload");

      await settings
        .getByRole("button", { name: "Back to the automatic ones" })
        .click();
      await t.until(
        async () => (await band()) === before,
        "taken back, the card is as it was",
      );
    } finally {
      await mine("/api/me/look", { look: null });
      await mine("/api/me/bio", { bio: "" });
    }
  },
};
