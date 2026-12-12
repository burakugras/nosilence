// SPDX-License-Identifier: AGPL-3.0-only
// A community's colour (ADR 0072): the owner picks it in the settings; every
// member's rail mark, channel column stripe and lobby band take it at once.
import { APP } from "../lib/api.mjs";

const MINT = ["rgb(158, 224, 210)", "rgb(255, 143, 177)"];

/** The two colours of the community's mark on the rail. */
const railMark = (page, id) =>
  page
    .locator(
      `a[href="/c/${id}"] .community-mark, a[href^="/c/${id}/"] .community-mark`,
    )
    .first()
    .evaluate((m) =>
      [".tl", ".round"].map(
        (s) => getComputedStyle(m.querySelector(s)).backgroundColor,
      ),
    );

export default {
  name: "community colour",
  async run(t) {
    const { A, B } = t;
    const id = t.community.id;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    const before = await railMark(B, id);

    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${t.community.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const picker = A.getByRole("group", { name: "Colour" });
    t.expect(
      (await picker.getByRole("radio").count()) === 8 &&
        (await picker.getByRole("radio", { checked: true }).count()) === 1,
      "the owner sees eight colours, the current one chosen",
    );
    if (JSON.stringify(before) === JSON.stringify(MINT))
      await picker.locator("label", { hasText: "Sky" }).click();
    await picker.locator("label", { hasText: "Mint" }).click();

    // B, without reloading: the rail mark and the channel column's stripe.
    await t.until(
      async () =>
        JSON.stringify(await railMark(B, id)) === JSON.stringify(MINT),
      "the member's rail mark takes the new colour",
      10_000,
    );
    await t.until(
      async () =>
        (await B.locator(".community-header").evaluate((h) =>
          getComputedStyle(h).getPropertyValue("--community-a").trim(),
        )) === "#9ee0d2",
      "the channel column's stripe takes it too",
      10_000,
    );
    // The lobby's band.
    await B.goto(APP + `/c/${id}`);
    const band = B.locator(".lobby-band");
    await band.waitFor({ timeout: 10_000 });
    t.expect(
      (await band.evaluate((b) =>
        getComputedStyle(b).getPropertyValue("--pattern-live").trim(),
      )) === "#ff8fb1",
      "the lobby band breathes in the community's colour",
    );

    // A member sees no colour picker.
    await B.locator(".community-header .community-name").click();
    await B.getByRole("dialog", { name: `${t.community.name} menu` })
      .getByRole("button", { name: /settings/i })
      .first()
      .click()
      .catch(() => {});
    t.expect(
      (await B.getByRole("group", { name: "Colour" }).count()) === 0,
      "a member cannot change it",
    );
    await B.keyboard.press("Escape");
    await A.keyboard.press("Escape");
  },
};
