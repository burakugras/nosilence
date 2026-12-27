// SPDX-License-Identifier: AGPL-3.0-only
// End-to-end encrypted channels (ADR 0030): the server holds only ciphertext;
// a new member reads the history with the key the server gives them;
// after someone is removed, new messages go with a new key.
import { APP, account, call, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "encryption",
  async run(t) {
    const { A } = t;
    // Its own community: others' joins and removals make keys too.
    const place = await freshCommunity(t.a, t.b, `E2E keys ${Date.now().toString(36)}`);
    const ch = place.text.id;
    const word = `gizli${Date.now().toString(36)}`;
    await A.goto(APP + t.channelUrl(place));
    const id = await say(A, `Toplantı yeri: ${word}`);

    // What the server keeps and sends: ciphertext only.
    const listed = async () =>
      (await call(`/api/channels/${ch}/messages`, { cookie: t.a.cookie }))
        .messages;
    const stored = (await listed()).find((m) => m.id === id);
    t.expect(stored && stored.text === undefined, "the server sends no text");
    t.expect(
      !Buffer.from(stored.ciphertext, "base64").includes(Buffer.from(word)),
      "the ciphertext does not contain the words",
    );
    const firstVersion = stored.key_version;

    // A third person joins with nobody else's app open: the server gives them
    // the key from its escrow (ADR 0032).
    for (const p of [A, t.B]) await p.goto("about:blank");
    const c = await account("c");
    const errors = [];
    const C = await signedInPage(t.A.context().browser(), c, errors);
    const invite = await call(`/api/communities/${place.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    await call("/api/invites/accept", {
      method: "POST",
      cookie: c.cookie,
      body: { token: new URL(invite.url).searchParams.get("token") },
    });
    await C.goto(APP + t.channelUrl(place));
    await C.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: word })
      .waitFor({ timeout: 20_000 });
    // Given by the server from its escrow (ADR 0032), not by a member's app.
    const theirKeys = await call(`/api/communities/${place.id}/keys`, { cookie: c.cookie });
    t.expect(
      theirKeys.envelopes.length > 0 && theirKeys.envelopes.every((e) => e.sealed_by === null),
      "the new member's keys came from the server's escrow",
    );

    await A.goto(APP + t.channelUrl(place));
    // A removes them: the next message goes with a new key.
    await call(`/api/communities/${place.id}/members/${c.user.id}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
    const after = await say(A, `after the removal ${word}`);
    const next = (await listed()).find((m) => m.id === after);
    t.expect(
      next.key_version === firstVersion + 1,
      `a new key after the removal (${firstVersion} → ${next.key_version})`,
    );
    // The others still read it.
    await t.B.goto(APP + t.channelUrl(place));
    await t.B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: `after the removal ${word}` })
      .waitFor({ timeout: 10_000 });
    t.expect(errors.length === 0, `no page errors for the third person: ${errors.join(" | ")}`);
    await C.context().close();
  },
};
