// SPDX-License-Identifier: AGPL-3.0-only
// Calls in a direct conversation (ADR 0110): A calls, B's card rings on
// another page, B accepts and hears A through the call's encryption; when
// both leave, the call leaves its line. A second call that A gives up on is
// missed, and in B's inbox (ADR 0112). A third one B declines is not missed
// for B, and A is not told (ADR 0130).
import { APP, call as get } from "../lib/api.mjs";
import { heard } from "../lib/voice.mjs";

export default {
  name: "calls",
  async run(t) {
    const { A, B } = t;
    const aName = t.a.user.display_name;
    await B.goto(APP + t.channelUrl());
    await A.goto(`${APP}/messages/${t.dm}`);

    await A.getByRole("button", { name: "Start a call" }).click();
    await A.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    const scene = (page) => page.getByRole("region", { name: "The call" });
    await scene(A).getByText("Ringing…").waitFor({ timeout: 10_000 });

    // B, on a community page, gets the card.
    const card = B.getByRole("alertdialog", { name: `Call from ${aName}` });
    await card.waitFor({ timeout: 10_000 });
    await card.getByRole("button", { name: "Accept" }).click();
    await B.waitForURL(`**/messages/${t.dm}`, { timeout: 10_000 });
    await B.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    for (const page of [A, B])
      await scene(page)
        .getByText("2 people in the call")
        .waitFor({ timeout: 15_000 });
    t.expect((await card.count()) === 0, "the card goes once answered");
    // The conversation list shows the call and its count (ADR 0111).
    await A.getByRole("link", { name: /\. 2 people in the call$/ }).waitFor({
      timeout: 10_000,
    });
    t.expect(
      await B.evaluate(() => window.__nosilenceRoom?.isE2EEEnabled),
      "the call is end-to-end encrypted",
    );
    await t.until(async () => (await heard(B)) > 0.02, "B hears A", 15_000);

    // Both leave: the call's line, worded for each.
    // A leaves first: B stays, alone, but the call was answered.
    await scene(A).getByRole("button", { name: "Leave the call" }).click();
    await scene(B)
      .getByText("1 person in the call")
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await scene(B).getByText("Nobody answered").count()) === 0,
      "left alone after a talk is not 'nobody answered'",
    );
    await scene(B).getByRole("button", { name: "Leave the call" }).click();
    const messages = (page) => page.getByRole("list", { name: "Messages" });
    await messages(A)
      .getByText(/^You started a call · /)
      .last()
      .waitFor({ timeout: 10_000 });
    await messages(B)
      .getByText(new RegExp(`^${aName} started a call · `))
      .last()
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await scene(A).count()) === 0,
      "the call's place goes when it ends",
    );

    // A calls again while B is elsewhere, and gives up before B answers: missed.
    await B.goto(APP + t.channelUrl());
    await A.getByRole("button", { name: "Start a call" }).click();
    const again = B.getByRole("alertdialog", { name: `Call from ${aName}` });
    await again.waitFor({ timeout: 10_000 });
    await scene(A).getByRole("button", { name: "Leave the call" }).click();
    await again.waitFor({ state: "detached", timeout: 10_000 });
    await messages(A)
      .getByText("Nobody answered your call")
      .last()
      .waitFor({ timeout: 10_000 });
    // Catch up says so, with Open rather than Reply (ADR 0111).
    await B.goto(APP + "/");
    const missed = B.locator(".catch-up-card", {
      hasText: `Missed call from ${aName}`,
    });
    await missed.waitFor({ timeout: 15_000 });
    t.expect(
      (await missed.getByRole("link", { name: "Open" }).count()) === 1 &&
        (await missed.getByRole("link", { name: "Reply" }).count()) === 0,
      "a missed call in Catch up opens the conversation, not a reply",
    );
    // The inbox has it under Missed calls (ADR 0112); a click opens the conversation.
    await B.getByRole("button", { name: /^Inbox/ })
      .first()
      .click();
    const panel = B.getByRole("complementary", { name: "Inbox" });
    await panel.getByRole("button", { name: "Calls", exact: true }).click();
    const call = panel.getByRole("listitem").first();
    await call.filter({ hasText: "Missed call" }).waitFor({ timeout: 10_000 });
    t.expect(
      (await call.textContent()).includes(aName) &&
        (await call.textContent()).includes("Direct message"),
      "the missed call is in the inbox, from A, in a direct message",
    );
    await call.getByRole("button").click();
    await B.waitForURL(`**/messages/${t.dm}**`, { timeout: 10_000 });
    await messages(B)
      .getByText(`Missed call from ${aName}`)
      .last()
      .waitFor({ timeout: 10_000 });

    // A third call, which B declines (ADR 0130): A sees only that nobody
    // answered; B's line says B declined it, and the inbox does not count it.
    const inboxCalls = async () =>
      (await get("/api/inbox?kind=calls", { cookie: t.b.cookie })).items.map(
        (i) => i.message.id,
      );
    const before = await inboxCalls();
    await A.getByRole("button", { name: "Start a call" }).click();
    const third = B.getByRole("alertdialog", { name: `Call from ${aName}` });
    await third.waitFor({ timeout: 10_000 });
    await third.getByRole("button", { name: "Decline" }).click();
    await scene(A).getByText("Nobody answered").waitFor({ timeout: 10_000 });
    await scene(A).getByRole("button", { name: "Leave the call" }).click();
    const declined = messages(B).locator(".call-line").last();
    await declined
      .getByText(`You declined ${aName}'s call`)
      .waitFor({ timeout: 10_000 });
    t.expect(
      !(await declined.evaluate((li) => li.classList.contains("missed"))),
      "a declined call is not shown as missed to B",
    );
    await t.until(
      async () =>
        (await messages(A).locator(".call-line").last().textContent()).includes(
          "Nobody answered your call",
        ),
      "A is told only that nobody answered",
      10_000,
    );
    t.expect(
      JSON.stringify(await inboxCalls()) === JSON.stringify(before),
      "the declined call is not in B's inbox",
    );
  },
};
