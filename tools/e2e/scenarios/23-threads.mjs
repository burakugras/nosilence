// SPDX-License-Identifier: AGPL-3.0-only
// Threads (ADR 0040): B starts a thread on A's message and replies in the
// side panel; the reply stays out of the channel and A, who wrote the first
// message, follows it: an unread count, then the panel. Replies arrive live
// both ways; the header lists the channel's threads; stopping following ends
// the count; search opens a reply in its thread; deleting the first message
// keeps the thread.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, freshCommunity } from "../lib/api.mjs";
import { messageAction, say } from "../lib/ui.mjs";

const messages = (page) => page.getByRole("list", { name: "Messages" }).first();
const panelOf = (page) => page.getByRole("complementary", { name: /^Thread: / });

async function reply(page, text) {
  const panel = panelOf(page);
  const composer = panel.getByRole("textbox", { name: "Message this thread" });
  await composer.fill(text);
  await composer.press("Enter");
  await panel.getByRole("list", { name: "Messages" }).getByText(text).waitFor({ timeout: 10_000 });
}

export default {
  name: "threads",
  async run(t) {
    const { A, B } = t;
    const tag = `th${Date.now().toString(36)}`;
    const c = await freshCommunity(t.a, t.b, `E2E threads ${tag}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    const before = `Before the thread ${tag}`;
    await say(A, before);
    const first = `Weekend plans ${tag}`;
    await say(A, first);

    // B starts a thread from the message and replies in it.
    const rootB = messages(B).locator("li", { hasText: first });
    await rootB.waitFor({ timeout: 10_000 });
    await messageAction(rootB, "Start a thread");
    await panelOf(B).waitFor({ timeout: 10_000 });
    t.expect(
      (await panelOf(B).getByRole("heading", { name: first }).count()) === 1,
      "the thread's title is its first message's first line",
    );
    await reply(B, `Saturday works ${tag}`);
    // The thread keeps its own last messages (ADR 0114): the channel's
    // message before its first one is not in it.
    t.expect(
      (await panelOf(B).getByText(before).count()) === 0,
      "the thread shows no channel message from before it",
    );

    // A: not in the channel's flow; a count under the first message.
    const rootA = messages(A).locator("li", { hasText: first });
    const summaryA = rootA.getByRole("button", { name: /1 reply/ });
    await summaryA.waitFor({ timeout: 10_000 });
    t.expect(
      (await summaryA.getByText("1 new").count()) === 1 &&
        (await messages(A).getByText(`Saturday works ${tag}`).count()) === 0,
      "A follows the thread of their message: one new reply, not in the channel",
    );

    // A opens it: the reply, and A follows.
    await summaryA.click();
    const panelA = panelOf(A);
    await panelA.getByText(`Saturday works ${tag}`).waitFor({ timeout: 10_000 });
    await panelA.getByRole("button", { name: "Following" }).waitFor({ timeout: 10_000 });
    await rootA.getByText("1 new").waitFor({ state: "detached", timeout: 10_000 });

    // Live both ways.
    await reply(A, `Sunday too ${tag}`);
    await panelOf(B).getByText(`Sunday too ${tag}`).waitFor({ timeout: 10_000 });

    // B closes it; a new reply shows as new for B, who wrote in it.
    await panelOf(B).getByRole("button", { name: "Close the thread" }).click();
    await reply(A, `Bring snacks ${tag}`);
    const summaryB = rootB.getByRole("button", { name: /3 replies/ });
    await summaryB.getByText("1 new").waitFor({ timeout: 10_000 });

    // The header lists the channel's threads.
    const threadsButton = B.getByRole("button", { name: /^Threads, 1 with new replies/ });
    await threadsButton.waitFor({ timeout: 10_000 });
    await threadsButton.click();
    await B.getByRole("dialog", { name: "Threads" })
      .getByRole("button", { name: new RegExp(`^${first}\\. 3 replies, 1 new`) })
      .click();
    await panelOf(B).getByText(`Bring snacks ${tag}`).waitFor({ timeout: 10_000 });

    // B stops following: no more counts.
    await panelOf(B).getByRole("button", { name: "Following" }).click();
    await panelOf(B).getByRole("button", { name: "Follow", exact: true }).waitFor();
    await panelOf(B).getByRole("button", { name: "Close the thread" }).click();
    await reply(A, `Last call ${tag}`);
    await rootB.getByRole("button", { name: /4 replies/ }).waitFor({ timeout: 10_000 });
    t.expect(
      (await rootB.getByText(/new$/).count()) === 0,
      "a thread B stopped following shows no new replies",
    );
    await panelOf(A).getByRole("button", { name: "Close the thread" }).click();

    // Search finds a reply and opens it in its thread.
    const box = A.getByRole("searchbox", { name: `Search ${c.name}` });
    await box.fill(`snacks ${tag}`);
    await box.press("Enter");
    const results = A.getByRole("complementary", { name: "Search results" });
    await results.getByRole("status").filter({ hasText: "1 result" }).waitFor({ timeout: 10_000 });
    await results.locator(".search-hit").first().click();
    await panelOf(A).getByText(`Bring snacks ${tag}`).waitFor({ timeout: 10_000 });
    // One panel on the right (ADR 0092): the thread took the results' place.
    await results.waitFor({ state: "detached", timeout: 5_000 });

    // The inbox hides the thread while it is open; closing it brings it back.
    const inbox = A.getByRole("button", { name: /^Inbox/ }).first();
    await inbox.click();
    await panelOf(A).waitFor({ state: "detached", timeout: 5_000 });
    await inbox.click();
    await panelOf(A).getByText(`Bring snacks ${tag}`).waitFor({ timeout: 5_000 });
    await panelOf(A).getByRole("button", { name: "Close the thread" }).click();

    // A deletes the first message: the thread stays, emptied of it.
    await messageAction(rootA, "Delete message");
    await confirmIn(A, "Delete");
    const shellB = messages(B).locator("li.deleted");
    await shellB
      .getByText("This message was deleted. Its thread stays.")
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await shellB.getByRole("button", { name: /4 replies/ }).count()) === 1 &&
        (await messages(B).getByText(first).count()) === 0,
      "the thread outlives its deleted first message",
    );
  },
};
