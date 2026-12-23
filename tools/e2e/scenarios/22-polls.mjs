// SPDX-License-Identifier: AGPL-3.0-only
// Polls (ADR 0039): A makes a poll from the composer; B sees it live, votes
// and changes the vote; A sees the counts move and who voted; the voting
// rules hold (one answer); A ends it early and no one can vote after that.
// The same in a direct conversation.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, freshCommunity } from "../lib/api.mjs";

async function makePoll(page, question, options, { multiple = false } = {}) {
  await page.getByRole("button", { name: "Create a poll" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a poll" });
  await dialog.getByLabel("Question").fill(question);
  for (let i = 0; i < options.length; i++) {
    if (i >= 2) await dialog.getByRole("button", { name: "Add an option" }).click();
    await dialog.getByLabel(`Option ${i + 1}`, { exact: true }).fill(options[i]);
  }
  if (multiple) await dialog.getByLabel("Allow several answers").check();
  await dialog.getByRole("button", { name: "Send poll" }).click();
  await dialog.waitFor({ state: "detached", timeout: 10_000 });
}

const pollOn = (page, question) =>
  page.getByRole("list", { name: "Messages" }).locator(".poll", { hasText: question }).last();

export default {
  name: "polls",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E polls ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // A's dialog refuses a poll without two options.
    await A.getByRole("button", { name: "Create a poll" }).click();
    const dialog = A.getByRole("dialog", { name: "Create a poll" });
    await dialog.getByLabel("Question").fill("Nothing to pick?");
    await dialog.getByLabel("Option 1", { exact: true }).fill("Only one");
    await dialog.getByRole("button", { name: "Send poll" }).click();
    await dialog.getByText("Give at least 2 options.").waitFor({ timeout: 5_000 });
    await dialog.getByRole("button", { name: "Cancel" }).click();

    const question = `Game night ${Date.now().toString(36)}?`;
    await makePoll(A, question, ["Saturday", "Sunday", "Next week"]);
    const pollB = pollOn(B, question);
    await pollB.waitFor({ timeout: 10_000 });
    t.expect(
      (await pollB.getByRole("radiogroup").count()) === 1 &&
        (await pollB.getByText("Select one answer").count()) === 1 &&
        (await pollB.getByText("Ends in 1 day").count()) === 1,
      "B sees a one-answer poll that runs a day",
    );

    // B votes Saturday, then moves to Sunday: one answer only.
    await pollB.getByRole("radio", { name: /^Saturday/ }).click();
    const pollA = pollOn(A, question);
    await pollA.getByRole("radio", { name: "Saturday, 1 (100%)" }).waitFor({ timeout: 10_000 });
    await pollB.getByRole("radio", { name: /^Sunday/ }).click();
    await pollA.getByRole("radio", { name: "Sunday, 1 (100%)" }).waitFor({ timeout: 10_000 });
    await pollA.getByRole("radio", { name: "Saturday, 0 (0%)" }).waitFor({ timeout: 10_000 });
    t.expect(
      (await pollB.getByRole("radio", { checked: true }).count()) === 1,
      "B has one answer picked",
    );

    // A votes too and sees who picked Sunday.
    await pollA.getByRole("radio", { name: /^Next week/ }).click();
    await pollB.getByText("2 votes").waitFor({ timeout: 10_000 });
    await pollA.getByRole("radio", { name: /^Sunday/ }).hover();
    await pollA.getByRole("tooltip").getByText("E2E B").waitFor({ timeout: 10_000 });

    // Polls cannot be edited.
    await pollA.hover();
    const itemA = A.getByRole("list", { name: "Messages" }).locator("li", { hasText: question });
    t.expect(
      (await itemA.getByRole("button", { name: "Edit message" }).count()) === 0,
      "no Edit on a poll",
    );

    // A ends it; B can no longer vote, the leader is marked.
    await pollA.getByRole("button", { name: "End poll" }).click();
    await confirmIn(A, "End poll");
    await pollB.getByText("Ended").waitFor({ timeout: 10_000 });
    t.expect(
      (await pollB.getByRole("radio", { name: /^Saturday/ }).isDisabled()) &&
        (await pollB.locator(".poll-choice.winner").count()) === 2,
      "an ended poll takes no votes; the tied leaders stand out",
    );
    t.expect(
      (await pollB.getByText("Tie").count()) === 1 &&
        (await pollB.locator(".poll-mark").count()) === 0,
      "an ended poll says it is a tie and has no marks to pick with (ADR 0114)",
    );

    // Several answers, in the direct conversation.
    await A.goto(`${APP}/messages/${t.dm}`);
    await B.goto(`${APP}/messages/${t.dm}`);
    const multi = `Snacks ${Date.now().toString(36)}?`;
    await makePoll(A, multi, ["Chips", "Fruit"], { multiple: true });
    const multiB = pollOn(B, multi);
    await multiB.waitFor({ timeout: 10_000 });
    await multiB.getByRole("checkbox", { name: /^Chips/ }).click();
    await multiB.getByRole("checkbox", { name: /^Fruit/ }).click();
    await pollOn(A, multi)
      .getByRole("checkbox", { name: "Fruit, 1 (100%)" })
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await multiB.getByRole("checkbox", { checked: true }).count()) === 2,
      "B picked both",
    );
    await multiB.getByRole("button", { name: "Remove vote" }).click();
    // Several answers: people are counted, not votes (ADR 0114).
    await pollOn(A, multi).getByText("0 people voted").waitFor({ timeout: 10_000 });
  },
};
