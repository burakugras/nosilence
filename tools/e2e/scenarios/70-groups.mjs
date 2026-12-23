// SPDX-License-Identifier: AGPL-3.0-only
// Group posts (ADR 0118): A looks for a group of two in a channel; B sees it
// live and joins, the post is full on both screens, B leaves and a place
// opens, B joins again. A's inbox has it under Groups, the group full. A
// closes it and B can no longer join. A direct conversation has no button.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, freshCommunity } from "../lib/api.mjs";

const postOn = (page, game) =>
  page
    .getByRole("list", { name: "Messages" })
    .locator(".group-post", { hasText: game })
    .last();

export default {
  name: "groups",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E groups ${Date.now().toString(36)}`,
    );
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // The dialog asks for the game first.
    await A.getByRole("button", { name: "Look for a group" }).click();
    const dialog = A.getByRole("dialog", { name: "Look for a group" });
    await dialog.getByLabel("Game").fill("");
    await dialog.getByRole("button", { name: "Post" }).click();
    await dialog.getByText("Write the game.").waitFor({ timeout: 5_000 });

    const game = `Deep Rock ${Date.now().toString(36)}`;
    await dialog.getByLabel("Game").fill(game);
    await dialog.getByLabel("Group size, with you").selectOption("2");
    await dialog.getByLabel("Note (optional)").fill("Bring a mic");
    await dialog.getByRole("button", { name: "Post" }).click();
    await dialog.waitFor({ state: "detached", timeout: 10_000 });

    const onB = postOn(B, game);
    await onB.waitFor({ timeout: 10_000 });
    t.expect(
      (await onB.getByText("1/2").count()) === 1 &&
        (await onB.getByText("Bring a mic").count()) === 1 &&
        (await onB
          .getByText(
            /^On now · closes in 1 h 59 min|^On now · closes in 2 h 0 min/,
          )
          .count()) === 1,
      "B sees the post: one of two, the note, on now for two hours",
    );
    const onA = postOn(A, game);
    t.expect(
      (await onA.getByRole("button", { name: "Join" }).count()) === 0 &&
        (await onA.getByRole("button", { name: "Close the group" }).count()) ===
          1,
      "the author has no Join, only Close",
    );

    // B joins: full on both screens.
    await onB.getByRole("button", { name: "Join" }).click();
    await onA.getByText("2/2").waitFor({ timeout: 10_000 });
    await onB
      .getByRole("button", { name: "Leave" })
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await onA
        .getByRole("list", { name: "People in the group" })
        .getByText("E2E B")
        .count()) === 1,
      "A sees B in the group",
    );

    // B leaves and a place opens; B joins again.
    await onB.getByRole("button", { name: "Leave" }).click();
    await onA.getByText("1/2").waitFor({ timeout: 10_000 });
    await onB.getByRole("button", { name: "Join" }).click();
    await onA.getByText("2/2").waitFor({ timeout: 10_000 });

    // A's inbox, Groups: B joined, the group full.
    await A.getByRole("button", { name: /^Inbox/ })
      .first()
      .click();
    const inbox = A.getByRole("complementary", { name: "Inbox" });
    await inbox.getByRole("button", { name: "Groups", exact: true }).click();
    const item = inbox.locator(".inbox-item", { hasText: game }).first();
    await item.waitFor({ timeout: 10_000 });
    t.expect(
      (await item.getByText("joined · full 2/2").count()) === 1 &&
        (await item.getByText("E2E B").count()) === 1,
      "A's inbox says B joined and the group is full",
    );
    await A.getByRole("button", { name: /^Inbox/ })
      .first()
      .click();

    // A closes it; B can no longer join or leave.
    await onA.getByRole("button", { name: "Close the group" }).click();
    await confirmIn(A, "Close the group");
    await onB.getByText("Closed").waitFor({ timeout: 10_000 });
    t.expect(
      (await onB.getByRole("button").count()) === 0,
      "a closed group offers nothing",
    );

    // Not in a direct conversation.
    await A.goto(`${APP}/messages/${t.dm}`);
    await A.getByRole("button", { name: "Create a poll" }).waitFor({
      timeout: 10_000,
    });
    t.expect(
      (await A.getByRole("button", { name: "Look for a group" }).count()) === 0,
      "a direct conversation has no group post",
    );
  },
};
