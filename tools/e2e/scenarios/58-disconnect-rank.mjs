// SPDX-License-Identifier: AGPL-3.0-only
// A moderator sees no Disconnect button on the owner's line in a voice
// channel; the owner sees one on the moderator's (ADR 0079).
import { call, freshCommunity } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "disconnect rank",
  async run(t) {
    const { A, B, expect } = t;
    const c = await freshCommunity(t.a, t.b, `Rank ${Date.now() % 100000}`);
    await call(`/api/communities/${c.id}/members/${t.b.user.id}`, {
      method: "PATCH",
      cookie: t.a.cookie,
      body: { role: "moderator" },
    });
    await joinVoice(t, A, c);
    await joinVoice(t, B, c);
    const room = (page) => page.getByRole("list", { name: `In ${c.voice.name}` });
    const owner = t.a.user.display_name;
    const moderator = t.b.user.display_name;

    // Both lines are there for the moderator, but no button on the owner's.
    await room(B).getByText(owner).waitFor();
    await room(B).getByText(moderator).waitFor();
    expect(
      (await room(B).getByRole("button", { name: `Disconnect ${owner}` }).count()) === 0,
      "no Disconnect button for a moderator on the owner's line",
    );

    // The owner outranks the moderator: the button is on their line.
    await room(A)
      .getByRole("button", { name: `Disconnect ${moderator}` })
      .waitFor({ timeout: 10_000 });

    for (const page of [A, B])
      await page.getByRole("button", { name: "Leave call" }).first().click();
  },
};
