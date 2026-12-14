// SPDX-License-Identifier: AGPL-3.0-only
// Scheduled events (ADR 0045): the owner plans one in a voice channel; a
// member sees it arrive, says they are interested (the owner sees it); the
// owner starts it early: the member's channel column shows it now with Join,
// which joins the channel; the owner ends it and it goes. A place written
// out instead of a channel, and deleting.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, freshCommunity } from "../lib/api.mjs";

const dialog = (page) => page.getByRole("dialog", { name: "Events" });

export default {
  name: "events",
  async run(t) {
    const { A, B } = t;
    const tag = `ev${Date.now().toString(36)}`;
    const community = `E2E events ${tag}`;
    const c = await freshCommunity(t.a, t.b, community);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // The owner plans one; the start is the next whole hour by default.
    await A.getByRole("button", { name: /^Events/ }).click();
    await dialog(A)
      .getByText(/No events planned/)
      .waitFor();
    await dialog(A)
      .getByRole("button", { name: /New event/ })
      .click();
    const form = A.getByRole("dialog", { name: "New event" });
    await form.getByLabel("Title").fill(`Game night ${tag}`);
    await form.getByLabel("Ends (optional)").fill("23:30");
    await form.getByLabel("Description (optional)").fill("Bring snacks");
    await A.screenshot({ path: `${t.results}/events-A-form.png` });
    await form.getByRole("button", { name: "Create event" }).click();
    const cardA = dialog(A).getByRole("listitem", {
      name: `Game night ${tag}`,
    });
    await cardA.waitFor({ timeout: 10_000 });
    t.expect(
      (await cardA.textContent()).includes("General"),
      "the event is in the voice channel",
    );

    // The member sees it arrive and is interested; the owner sees that.
    const row = B.getByRole("button", { name: "Events, 1 planned" });
    await row.waitFor({ timeout: 10_000 });
    await row.click();
    const cardB = dialog(B).getByRole("listitem", {
      name: `Game night ${tag}`,
    });
    t.expect(
      (await dialog(B)
        .getByRole("button", { name: /New event/ })
        .count()) === 0,
      "a member cannot create events",
    );
    await cardB.getByRole("button", { name: "I'm interested" }).click();
    await cardB.getByRole("button", { name: "Interested" }).waitFor();
    await cardA
      .getByText(`1 interested: ${t.b.user.display_name}`)
      .waitFor({ timeout: 10_000 });
    t.expect(true, "the owner sees who is interested");
    await A.screenshot({ path: `${t.results}/events-A-dialog.png` });
    await dialog(B).getByRole("button", { name: "Close" }).click();

    // Started early: the member's column says so, with Join.
    await cardA.getByRole("button", { name: "Start now" }).click();
    const join = B.getByRole("button", {
      name: `Join Game night ${tag} in General`,
    });
    await join.waitFor({ timeout: 10_000 });
    await B.screenshot({ path: `${t.results}/events-B-now.png` });
    await join.click();
    await B.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    t.expect(true, "Join joins the event's voice channel");
    await B.getByRole("button", { name: "Leave call" }).click();

    // Ended: it goes for everyone.
    await cardA.getByRole("button", { name: "End event" }).click();
    await join.waitFor({ state: "detached", timeout: 10_000 });
    await dialog(A)
      .getByText(/No events planned/)
      .waitFor({ timeout: 10_000 });
    t.expect(true, "an ended event goes");

    // Somewhere else, then deleted.
    await dialog(A)
      .getByRole("button", { name: /New event/ })
      .click();
    await form.getByLabel("Title").fill(`Picnic ${tag}`);
    // The choice is a card (ADR 0082): a click on it, as a person does.
    await form.locator("label", { hasText: "Somewhere else" }).click();
    await form.getByLabel("Place").fill("Maçka Park");
    await form.getByRole("button", { name: "Create event" }).click();
    const picnic = dialog(A).getByRole("listitem", { name: `Picnic ${tag}` });
    await picnic.getByText("Maçka Park").waitFor({ timeout: 10_000 });
    await picnic.getByRole("button", { name: "Delete" }).click();
    await confirmIn(A, "Delete");
    await picnic.waitFor({ state: "detached", timeout: 10_000 });
    await B.getByRole("button", { name: "Events", exact: true }).waitFor({
      timeout: 10_000,
    });
    t.expect(true, "a deleted event goes for everyone");
    await dialog(A).getByRole("button", { name: "Close" }).click();
  },
};
