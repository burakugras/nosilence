// SPDX-License-Identifier: AGPL-3.0-only
// Keyboard navigation (ADR 0086): "Skip to content" is the first Tab stop.
// F6 steps through the page's areas and lands on the newest message. The
// arrows move between messages, with the message's tools showing. R answers
// a message and Escape goes back to the message box.
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "keyboard",
  async run(t) {
    const { A } = t;
    await A.goto(APP + t.channelUrl());
    const first = `keys one ${Date.now()}`;
    const second = `keys two ${Date.now()}`;
    await say(A, first);
    await say(A, second);
    const list = A.getByRole("list", { name: "Messages" });
    const row = (text) =>
      list.locator("li[data-message-id]", { hasText: text });
    const focusedText = () =>
      A.evaluate(() => document.activeElement?.textContent ?? "");

    // From the top of the page, Tab first reaches "Skip to content".
    // (The focus starts at the top of the page, as after a load.)
    await A.evaluate(() => {
      document.body.tabIndex = -1;
      document.body.focus();
      document.body.removeAttribute("tabindex");
    });
    await A.keyboard.press("Tab");
    const skip = A.getByRole("link", { name: "Skip to content" });
    t.expect(
      await skip.evaluate((el) => el === document.activeElement),
      "Tab first reaches Skip to content",
    );
    await A.keyboard.press("Enter");
    t.expect(
      (await focusedText()).includes(second),
      "Skip to content lands on the newest message",
    );

    // F6 goes round the areas and comes back to the messages.
    const areas = [];
    for (let i = 0; i < 6; i++) {
      await A.keyboard.press("F6");
      areas.push(
        await A.evaluate(
          () =>
            document.activeElement?.closest("[data-region]")?.dataset.region ??
            "",
        ),
      );
    }
    for (const area of ["communities", "side", "messages", "composer"])
      t.expect(areas.includes(area), `F6 reaches ${area}: ${areas.join(", ")}`);

    // On the newest message: Up moves, the tools show, the stop follows.
    await row(second).focus();
    await A.keyboard.press("ArrowUp");
    t.expect(
      await row(first).evaluate((el) => el === document.activeElement),
      "Up moves to the message before",
    );
    t.expect(
      await row(first).locator(".message-actions").isVisible(),
      "the focused message shows its tools",
    );
    await row(first).screenshot({ path: `${t.results}/keyboard-focused.png` });

    // R answers it; the box takes the focus.
    await A.keyboard.press("r");
    await A.getByText("Replying to").waitFor({ timeout: 5_000 });
    const box = A.getByRole("textbox", { name: /^Message / });
    t.expect(
      await box.evaluate((el) => el === document.activeElement),
      "R answers the message and the box takes the focus",
    );
    await A.keyboard.press("Escape");
    await A.screenshot({ path: `${t.results}/keyboard-page.png` });
  },
};
