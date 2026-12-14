// SPDX-License-Identifier: AGPL-3.0-only
// Repeating events (ADR 0066): the owner plans a weekly event; the card says
// how it repeats; skipping a time moves it a week on; a time that is started
// and ended moves it on too, and the member stays interested.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, freshCommunity } from "../lib/api.mjs";

const dialog = (page) => page.getByRole("dialog", { name: "Events" });

export default {
  name: "repeating events",
  async run(t) {
    const { A, B } = t;
    const tag = `rep${Date.now().toString(36)}`;
    const c = await freshCommunity(t.a, t.b, `E2E repeat ${tag}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    await A.getByRole("button", { name: /^Events/ }).click();
    await dialog(A).getByRole("button", { name: /New event/ }).click();
    const form = A.getByRole("dialog", { name: "New event" });
    await form.getByLabel("Title").fill(`Weekly ${tag}`);
    const repeats = form.getByLabel("Repeats");
    const weekly = (await repeats.locator("option").allTextContents()).find((o) =>
      o.startsWith("Every week on "),
    );
    t.expect(!!weekly, "the choices name the weekday");
    await repeats.selectOption("weekly");
    await form.getByLabel("Last day (optional)").waitFor();
    await form.getByRole("button", { name: "Create event" }).click();
    const card = dialog(A).getByRole("listitem", { name: `Weekly ${tag}` });
    await card.getByText(weekly).waitFor({ timeout: 10_000 });

    // The member is interested.
    await B.getByRole("button", { name: "Events, 1 planned" }).click({ timeout: 10_000 });
    const cardB = dialog(B).getByRole("listitem", { name: `Weekly ${tag}` });
    await cardB.getByRole("button", { name: "I'm interested" }).click();
    await card.getByText(/^1 interested/).waitFor({ timeout: 10_000 });

    // Skipping this time: a week later (beyond a week, the card shows a date).
    const when = card.locator(".event-when");
    const before = await when.textContent();
    await card.getByRole("button", { name: "Skip this time" }).click();
    await A.waitForFunction(
      ([el, was]) => el && el.textContent !== was,
      [await when.elementHandle(), before],
      { timeout: 10_000 },
    );
    const skipped = await when.textContent();
    t.expect(/\d{4}/.test(skipped), `skipped to a week later (${before} → ${skipped})`);

    // Started and ended: the card stays, planned again, the member still interested.
    await card.getByRole("button", { name: "Start now" }).click();
    await card.getByRole("button", { name: "End this time" }).click({ timeout: 10_000 });
    await card.getByRole("button", { name: "Start now" }).waitFor({ timeout: 10_000 });
    t.expect(
      (await card.getByText(/^1 interested/).count()) === 1,
      "those interested stay interested",
    );
    await cardB.getByRole("button", { name: "Interested" }).waitFor({ timeout: 10_000 });

    // Deleted (after the app's confirm): the series goes.
    await card.getByRole("button", { name: "Delete" }).click();
    await confirmIn(A, "Delete");
    await card.waitFor({ state: "detached", timeout: 10_000 });
    await dialog(A).getByRole("button", { name: "Close" }).click();
  },
};
