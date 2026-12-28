// SPDX-License-Identifier: AGPL-3.0-only
// Community statistics (ADR 0132): B joins (by an invite), writes and spends
// a little time in voice; the owner's Statistics section counts it. The
// server refuses B, a member.
import { APP, api, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "stats",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E stats ${Date.now().toString(36)}`,
    );
    await B.goto(APP + t.channelUrl(c));
    for (const n of [1, 2, 3])
      await say(B, `counted ${n} ${Date.now().toString(36)}`);
    await joinVoice(t, B, c);
    await B.waitForTimeout(3_000);
    await B.getByRole("button", { name: "Leave call" }).click();

    const refused = await api(`/api/communities/${c.id}/stats`, {
      cookie: t.b.cookie,
    });
    t.expect(
      refused.status === 403,
      `a member may not see them (${refused.status})`,
    );

    await A.goto(APP + t.channelUrl(c));
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings
      .getByRole("button", { name: "Statistics", exact: true })
      .click();
    await settings.getByText("Active this week").waitFor({ timeout: 10_000 });

    const tile = (label) =>
      settings
        .locator(".stat-tile", { hasText: label })
        .locator(".stat-tile-value")
        .innerText();
    t.expect(
      (await tile("Members")) === "2",
      `two members (${await tile("Members")})`,
    );
    t.expect(
      (await tile("Messages")) === "3",
      `three messages (${await tile("Messages")})`,
    );
    t.expect((await tile("Active this week")) === "1", "one active member");
    // Nobody left: only who joined (ADR 0141).
    await settings.getByText("+1 joined", { exact: true }).waitFor();
    await settings
      .getByRole("img", { name: /^Messages per day: 3 messages/ })
      .waitFor();
    // B's few seconds in voice: under a minute, but a session.
    const voice = await tile("Time in voice");
    t.expect(/^\d+ min$/.test(voice), `time in voice in minutes (${voice})`);
    await settings
      .locator(".stat-list")
      .getByText("1 joined", { exact: true })
      .waitFor();
    // The next scenario starts without a dialog in its way.
    await A.keyboard.press("Escape");
  },
};
