// SPDX-License-Identifier: AGPL-3.0-only
// Settings and forms (ADR 0075): a friend's remove and block wait in a menu;
// a new group's friends are cards and the chosen show as chips; voice
// choices are cards with a line each; privacy settings are rows with a line.
// Nothing is removed, blocked or created: other scenarios need the friends.
import { account, APP, call } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

export default {
  name: "settings and forms",
  async run(t) {
    const { A } = t;
    const bName = t.b.user.display_name;

    // Friends: Message in the row; remove and block in its menu.
    await A.goto(APP + "/friends");
    await A.getByRole("tab", { name: /^All/ }).click();
    const row = A.getByRole("list", { name: /^Friends/ }).locator("li", {
      hasText: bName,
    });
    await row.waitFor({ timeout: 10_000 });
    t.expect(
      (await row.getByRole("button", { name: "Message" }).count()) === 1 &&
        (await row.getByRole("button", { name: "Block" }).count()) === 0 &&
        (await row.textContent()).includes(`@${t.b.user.username}`),
      "a friend's row shows Message and their @username, not Block",
    );
    await row.getByRole("button", { name: `More for ${bName}` }).click();
    const menu = A.getByRole("dialog", { name: `${bName} menu` });
    t.expect(
      (await menu.getByRole("button", { name: "Remove friend" }).count()) ===
        1 && (await menu.getByRole("button", { name: "Block" }).count()) === 1,
      "its menu holds Remove friend and Block",
    );
    await A.keyboard.press("Escape");

    // A new group: cards, chips, and Create says why with too few (ADR 0109).
    // It needs two friends; accounts new to this run have only B.
    const { friends } = await call("/api/friends", { cookie: t.a.cookie });
    if (friends.length < 2) {
      const c = await account("c");
      const C = await signedInPage(A.context().browser(), c, []);
      await call("/api/friends", {
        method: "POST",
        cookie: t.a.cookie,
        body: { user_id: c.user.id },
      });
      await call(`/api/friends/${t.a.user.id}/accept`, {
        method: "POST",
        cookie: c.cookie,
      });
      await C.context().close();
    }
    await A.goto(APP + "/messages");
    const cards = A.locator(".group-friend");
    await cards.first().waitFor({ timeout: 10_000 });
    const create = A.getByRole("button", { name: "Create group" });
    await create.click();
    const tooFew = A.getByRole("alert").filter({ hasText: "Choose at least two friends." });
    await tooFew.waitFor({ timeout: 5_000 });
    t.expect(true, "Create group with too few says why");
    await cards.nth(0).click();
    await cards.nth(1).click();
    const chips = A.getByRole("list", { name: "Chosen" }).getByRole("listitem");
    t.expect(
      (await chips.count()) === 2 && (await tooFew.count()) === 0,
      "two chosen: two chips, and the message is gone",
    );
    await chips.first().getByRole("button").click();
    t.expect((await chips.count()) === 1, "a chip takes its friend out again");

    // Settings: voice choices as cards, privacy as rows with a line.
    await A.goto(APP + t.channelUrl());
    await A.locator(".user-panel").getByRole("button", { name: "Settings" }).click();
    const dialog = A.getByRole("dialog");
    await dialog.getByRole("button", { name: "Voice and video" }).click();
    const noise = dialog.getByRole("group", { name: "Noise suppression" });
    await noise.waitFor({ timeout: 5000 });
    t.expect(
      (await noise.locator(".level-card").count()) === 3 &&
        (await noise
          .getByRole("radio", { name: /^Standard The browser/ })
          .isChecked()),
      "noise suppression is three cards, each with a line",
    );
    await dialog.getByRole("button", { name: "Username and privacy" }).click();
    const typing = dialog.getByRole("checkbox", {
      name: /^Show others when I'm typing Never while/,
    });
    await typing.waitFor({ timeout: 5000 });
    t.expect(
      (await dialog.locator(".toggle-row").count()) === 4 &&
        (await dialog
          .getByRole("checkbox", { name: /^Ask before opening YouTube When a video/ })
          .isChecked()),
      "privacy settings are rows with a line under each",
    );

    // The account deletion form reads in one column, its button under the
    // text (it was squeezed into two since ADR 0055).
    await dialog.getByRole("button", { name: "Account" }).click();
    const deletion = dialog.getByRole("form", { name: "Delete account" });
    await deletion.waitFor({ timeout: 5000 });
    const [text, button] = await Promise.all([
      deletion.locator("p").first().boundingBox(),
      deletion.getByRole("button", { name: "Delete my account" }).boundingBox(),
    ]);
    t.expect(
      text.width > 250 && button.y > text.y + text.height,
      `the deletion form is one column (text ${Math.round(text.width)} px wide)`,
    );
    await A.keyboard.press("Escape");
  },
};
