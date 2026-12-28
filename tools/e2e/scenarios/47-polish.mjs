// SPDX-License-Identifier: AGPL-3.0-only
// The polish of ADR 0068: a mention shows the person's display name (the
// @username on hover); a message that comes while the channel is open slides
// in, unless the system asks for less motion; people without a picture get a
// pattern of their own; the friends page shows the user's @username to copy;
// an empty Catch up offers ways on.
import { APP, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "polish",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E polish ${Date.now() % 100000}`,
    );
    const tag = Date.now() % 100000;
    // An earlier scenario may have left the page asking for less motion.
    await A.emulateMedia({ reducedMotion: "no-preference" });
    await A.goto(APP + t.channelUrl(c));
    await B.goto(APP + t.channelUrl(c));
    const messages = (page) => page.getByRole("list", { name: "Messages" });
    for (const page of [A, B])
      await page
        .getByRole("textbox", { name: /^Message / })
        .waitFor({ timeout: 15_000 });

    // B mentions A by username; both see A's display name.
    await say(B, `@${t.a.user.username} ready ${tag}?`);
    const row = messages(A).locator("li", { hasText: `ready ${tag}?` });
    await row.waitFor({ timeout: 15_000 });
    const chip = row.locator(".mention");
    t.expect(
      (await chip.textContent()) === `@${t.a.user.display_name}`,
      "the mention shows the display name",
    );
    t.expect(
      (await chip.getAttribute("title")) === `@${t.a.user.username}`,
      "with the @username on hover",
    );

    // It came while A had the channel open: it slides in.
    t.expect(
      (await row.getAttribute("class")).includes("arrived"),
      "a live message is marked as arrived",
    );
    const animation = () =>
      row.evaluate((li) => getComputedStyle(li).animationName);
    t.expect((await animation()) === "message-arrive", "and slides in");
    await A.emulateMedia({ reducedMotion: "reduce" });
    t.expect(
      (await animation()) === "none",
      "not when the system asks for less motion",
    );
    await A.emulateMedia({ reducedMotion: "no-preference" });

    // Messages there before the page opened do not move.
    await A.reload();
    await row.waitFor({ timeout: 15_000 });
    t.expect(
      !(await row.getAttribute("class"))?.includes("arrived"),
      "messages loaded with the page stay still",
    );

    // Without a picture: a pattern, not a photo.
    const avatar = row.locator(".avatar").first();
    if (await avatar.count()) {
      t.expect(
        (await avatar.locator("svg.avatar-figure g").count()) > 0,
        "a person without a picture gets their pattern",
      );
    }

    // The friends page: the user's @username, copied with one click.
    await A.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await A.goto(`${APP}/friends`);
    await A.getByRole("button", { name: "Add a friend" }).click();
    const card = A.getByRole("complementary", { name: "Your username" });
    await card.waitFor({ timeout: 10_000 });
    t.expect(
      (await card.textContent()).includes(`@${t.a.user.username}`),
      "the friends page shows the user's @username",
    );
    await card.getByRole("button", { name: "Copy" }).click();
    await card.getByRole("button", { name: "Copied" }).waitFor();
    t.expect(
      (await A.evaluate(() => navigator.clipboard.readText())) ===
        `@${t.a.user.username}`,
      "Copy puts it on the clipboard",
    );

    // Catch up with nothing new: three ways on (or the feed, if not empty).
    await A.goto(`${APP}/`);
    await A.getByRole("heading", { name: /^Welcome back, / }).waitFor({
      timeout: 10_000,
    });
    const ideas = A.getByRole("list", { name: "Ideas" });
    const feed = A.locator(".catch-up-list");
    await ideas.or(feed).first().waitFor({ timeout: 10_000 });
    if (await ideas.isVisible()) {
      await ideas
        .getByRole("button", { name: /^Find a channel or person/ })
        .click();
      await A.getByRole("dialog").first().waitFor({ timeout: 5_000 });
      t.expect(
        true,
        "an empty Catch up opens the quick switcher from its ideas",
      );
      await A.keyboard.press("Escape");
    } else {
      t.log("Catch up has news for A: the ideas are not shown");
    }
  },
};
