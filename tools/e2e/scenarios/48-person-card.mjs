// SPDX-License-Identifier: AGPL-3.0-only
// A person's card (ADR 0069): an author's name in a channel opens it, with
// the band, names, role and what can be done (a friend shows as Friends); a
// mention opens the same card; in a direct conversation the author's name
// opens the card outside a community.
import { APP, freshCommunity } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";
import { say, settled } from "../lib/ui.mjs";

export default {
  name: "person card",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E card ${Date.now() % 100000}`);
    const tag = Date.now() % 100000;
    await B.goto(APP + t.channelUrl(c));
    await say(B, `@${t.a.user.username} card time ${tag}`);

    await A.goto(APP + t.channelUrl(c));
    const row = A.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: `card time ${tag}`,
    });
    await row.waitFor({ timeout: 15_000 });

    // The author's name opens B's card.
    await row.getByRole("button", { name: t.b.user.display_name }).click();
    const card = A.getByRole("dialog", { name: t.b.user.display_name });
    await card.waitFor({ timeout: 5_000 });
    const text = await card.textContent();
    t.expect(
      text.includes(`@${t.b.user.username}`),
      "the card shows the @username",
    );
    t.expect(
      (await card.locator(".person-card-band").count()) === 1,
      "with the person's band",
    );
    t.expect(
      (await card.getByRole("button", { name: "Message" }).count()) === 1,
      "Message is offered",
    );
    t.expect(
      text.includes("Friends") &&
        (await card.getByRole("button", { name: "Add friend" }).count()) === 0,
      "a friend shows as Friends, not Add friend",
    );
    for (const theme of ["light", "dark"]) {
      await setLook(A, theme, "violet");
      await A.screenshot({ path: `${t.results}/person-card-${theme}.png` });
    }
    await setLook(A, "light", "violet");
    await A.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });

    // A mention opens the mentioned person's card: here, A's own.
    await row
      .getByRole("button", { name: `@${t.a.user.display_name}` })
      .click();
    const own = A.getByRole("dialog", { name: t.a.user.display_name });
    await own.waitFor({ timeout: 5_000 });
    t.expect(
      (await own.textContent()).toLowerCase().includes("owner"),
      "a mention opens the card, with the member's role",
    );
    await A.keyboard.press("Escape");

    // A direct conversation: the author's name opens the card too.
    // A writes first: under an earlier message of B's own, B's has no name.
    await A.goto(`${APP}/messages/${t.dm}`);
    await say(A, `before the card ${tag}`);
    await B.goto(`${APP}/messages/${t.dm}`);
    await say(B, `direct card ${tag}`);
    const direct = A.getByRole("list", { name: "Messages" }).locator("li", {
      hasText: `direct card ${tag}`,
    });
    await direct.waitFor({ timeout: 15_000 });
    await direct.getByRole("button", { name: t.b.user.display_name }).click();
    const dmCard = A.getByRole("dialog", { name: t.b.user.display_name });
    await dmCard.waitFor({ timeout: 5_000 });
    t.expect(
      (await dmCard.textContent()).includes(`@${t.b.user.username}`),
      "in a direct conversation the card opens as well",
    );
    await settled(A);
    const box = await dmCard.boundingBox();
    const name = await direct
      .getByRole("button", { name: t.b.user.display_name })
      .boundingBox();
    t.expect(
      box.y + box.height <= name.y || box.y >= name.y + name.height,
      "the card never covers the name it opened from",
    );
    await A.screenshot({ path: `${t.results}/person-card-direct.png` });
    await A.keyboard.press("Escape");
  },
};
