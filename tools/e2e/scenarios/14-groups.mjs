// SPDX-License-Identifier: AGPL-3.0-only
// End-to-end encrypted conversations (ADR 0031): a direct message and a group
// hold only ciphertext on the server; someone added to a group reads its
// history; after someone is removed, new messages go with a new key.
import { APP, account, call } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

/** `a` and `b` as friends (once). */
async function befriend(a, b) {
  const listed = JSON.stringify(await call("/api/friends", { cookie: a.cookie }));
  if (listed.includes(b.user.id)) return;
  await call("/api/friends", {
    method: "POST",
    cookie: a.cookie,
    body: { user_id: b.user.id },
  });
  await call(`/api/friends/${a.user.id}/accept`, { method: "POST", cookie: b.cookie });
}

export default {
  name: "encrypted conversations",
  async run(t) {
    const { A, B } = t;
    const word = `sir${Date.now().toString(36)}`;
    const messages = async (who, id) =>
      (await call(`/api/conversations/${id}/messages`, { cookie: who.cookie })).messages;

    // The direct message: only ciphertext on the server.
    await A.goto(`${APP}/messages/${t.dm}`);
    const direct = await say(A, `direkt ${word}`);
    const stored = (await messages(t.a, t.dm)).find((m) => m.id === direct);
    t.expect(stored.text === undefined && stored.ciphertext, "the server holds a direct message as ciphertext");
    t.expect(
      !Buffer.from(stored.ciphertext, "base64").includes(Buffer.from(word)),
      "the ciphertext does not contain the words",
    );
    t.expect(
      (await A.getByText(/not end-to-end encrypted/).count()) === 0,
      "no 'not end-to-end encrypted' notice any more",
    );

    // A group of A, B and C.
    const browser = A.context().browser();
    const errors = [];
    const c = await account("c");
    const C = await signedInPage(browser, c, errors);
    const d = await account("d");
    const D = await signedInPage(browser, d, errors);
    for (const other of [t.b, c, d]) await befriend(t.a, other);
    const { conversation } = await call("/api/conversations", {
      method: "POST",
      cookie: t.a.cookie,
      body: { member_ids: [t.b.user.id, c.user.id], name: `E2E ${word}` },
    });
    const group = conversation.id;

    await A.goto(`${APP}/messages/${group}`);
    await say(A, `grup ${word}`);
    // The header counts the people; the panel shows them with pictures and
    // names each Remove button (ADR 0109).
    await A.getByText("3 people", { exact: true }).waitFor({ timeout: 10_000 });
    await A.getByText("Group: 3 people").click();
    const members = A.getByRole("list", { name: "Group members" });
    t.expect((await members.locator("li .avatar").count()) === 3, "the group's people have pictures");
    t.expect(
      (await members.getByRole("button", { name: `Remove ${t.b.user.display_name}` }).count()) === 1,
      "the creator's Remove button names who",
    );
    await A.getByText("Group: 3 people").click();
    for (const page of [B, C]) {
      await page.goto(`${APP}/messages/${group}`);
      await page
        .getByRole("list", { name: "Messages" })
        .locator("li", { hasText: `grup ${word}` })
        .waitFor({ timeout: 15_000 });
    }

    // D is added: a member's app gives them the keys, history included.
    await call(`/api/conversations/${group}/members`, {
      method: "POST",
      cookie: t.a.cookie,
      body: { user_ids: [d.user.id] },
    });
    await D.goto(`${APP}/messages/${group}`);
    await D.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: `grup ${word}` })
      .waitFor({ timeout: 20_000 });
    // Given by the server from its escrow (ADR 0032), not by a member's app.
    const theirKeys = await call(`/api/conversations/${group}/keys`, { cookie: d.cookie });
    t.expect(
      theirKeys.envelopes.length > 0 && theirKeys.envelopes.every((e) => e.sealed_by === null),
      "the new member's keys came from the server's escrow",
    );

    // C is removed: the next message goes with a new key.
    const before = (await messages(t.a, group))[0].key_version;
    await call(`/api/conversations/${group}/members/${c.user.id}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
    const after = await say(A, `C gitti ${word}`);
    const next = (await messages(t.a, group)).find((m) => m.id === after);
    t.expect(
      next.key_version === before + 1,
      `a new key after the removal (${before} → ${next.key_version})`,
    );
    await D.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: `C gitti ${word}` })
      .waitFor({ timeout: 15_000 });

    // The conversations' search finds it through the blind index.
    const box = D.getByRole("searchbox", { name: "Search your conversations" });
    await box.fill(`gitti ${word}`);
    await box.press("Enter");
    await D.getByRole("complementary", { name: "Search results" })
      .getByRole("status")
      .filter({ hasText: "1 result" })
      .waitFor({ timeout: 10_000 });

    t.expect(errors.length === 0, `no page errors for C and D: ${errors.join(" | ")}`);
    await C.context().close();
    await D.context().close();
    // Everyone leaves: the group goes, so test accounts do not collect them.
    for (const who of [t.a, t.b, d])
      await call(`/api/conversations/${group}/members/${who.user.id}`, {
        method: "DELETE",
        cookie: who.cookie,
      });
  },
};
