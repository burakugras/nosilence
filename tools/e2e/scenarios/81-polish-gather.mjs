// SPDX-License-Identifier: AGPL-3.0-only
// Polish (ADR 0143): someone joining the user's call later stays in sight in
// the channel list; the new group page sits in the middle with its count in
// line with the cards; the empty saved messages say how to save; the empty
// events dialog is as roomy under its button as over its mark.
import { settled } from "../lib/ui.mjs";
import { APP } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";
import { joinVoice } from "../lib/voice.mjs";

const box = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    });

export default {
  name: "polish gather",
  async run(t) {
    const { A, B } = t;
    await A.setViewportSize({ width: 1280, height: 860 });

    for (const theme of ["light", "dark"]) {
      // The empty events dialog: balanced.
      await A.goto(APP + t.channelUrl());
      await setLook(A, theme);
      await A.locator(".side-list")
        .getByText("Events", { exact: true })
        .click();
      const dialog = A.getByRole("dialog", { name: "Events" });
      await dialog.locator(".events-new").waitFor();
      const outer = await box(A, ".modal:has(.events-dialog)");
      const mark = await box(A, ".events-dialog .empty-mark");
      const title = await box(A, ".modal:has(.events-dialog) h2");
      const button = await box(A, ".events-dialog .events-new");
      const over = mark.top - title.bottom;
      const under = outer.bottom - button.bottom;
      t.expect(
        Math.abs(over - under) <= 12,
        `events: room over the mark ${Math.round(over)}, under the button ${Math.round(under)} (${theme})`,
      );
      await A.keyboard.press("Escape");

      // Saved messages, empty: one clear sentence.
      await A.getByRole("button", { name: /^Saved/ })
        .first()
        .click();
      const saved = A.getByRole("complementary", { name: /Saved messages/ });
      // Earlier scenarios may have saved something; the hint is for empty.
      await saved.locator(".empty-state, li").first().waitFor();
      if ((await saved.locator("li").count()) === 0)
        await saved.getByText(/To keep a message here/).waitFor();
      else t.log("saved messages not empty: hint not checked");
      await A.keyboard.press("Escape");

      // The new group page: in the middle, the count over the cards.
      await A.goto(APP + "/messages");
      await setLook(A, theme);
      await A.locator(".group-friend").first().waitFor();
      const page = await box(A, ".main-scroll");
      const form = await box(A, ".main-scroll > section");
      const left = form.left - page.left;
      const right = page.right - form.right;
      t.expect(
        Math.abs(left - right) <= 16,
        `new group in the middle (${Math.round(left)} | ${Math.round(right)}, ${theme})`,
      );
      const count = await box(A, ".group-chosen > .section-title");
      const card = await box(A, ".group-friend");
      t.expect(
        Math.abs(count.left - card.left) <= 1,
        `count in line with the cards (${count.left} / ${card.left}, ${theme})`,
      );
    }

    // In a call, someone joining later stays in sight.
    await joinVoice(t, A);
    await A.locator(".voice-entry.current").waitFor();
    await settled(A);
    await joinVoice(t, B);
    const bName = t.b.user.display_name;
    const row = A.locator(".voice-entry.current .voice-person", {
      hasText: bName,
    });
    await row.waitFor();
    await t.until(async () => {
      const list = await box(A, ".side-list");
      const fading = (
        (await A.locator(".side-list").getAttribute("data-more")) ?? ""
      ).includes("below");
      const r = await row.evaluate((e) => e.getBoundingClientRect().bottom);
      // Inside the list, and clear of the 28px fade at its foot if it has one.
      return r <= list.bottom - (fading ? 28 : 0);
    }, `${bName} in sight in the channel list`);
  },
};
