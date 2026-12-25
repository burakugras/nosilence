// SPDX-License-Identifier: AGPL-3.0-only
// Polish (ADR 0145): a poll shows no "0% · 0" before the first vote; when the
// day starts with the first unseen message, "New" sits on the day's line;
// Catch up says "caught up" once; a friends tab with one list has no heading
// repeating the tab.
import { APP, freshCommunity } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "polish repeats",
  async run(t) {
    const { A, B } = t;
    await A.setViewportSize({ width: 1280, height: 860 });
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E repeats ${Date.now() % 100000}`,
    );
    const url = `/c/${c.id}/${c.text.id}`;

    // B writes while A is elsewhere: today's first message is new to A.
    await A.goto(APP + "/friends");
    await B.goto(APP + url);
    const word = `first today ${Date.now() % 100000}`;
    await say(B, word);
    await say(B, "and a second one");

    await A.goto(APP + url);
    for (const theme of ["light", "dark"]) {
      await setLook(A, theme);
      const divider = A.locator(".messages li.day-divider.with-new");
      await divider.waitFor();
      t.expect(
        (await divider.locator(".day-new").innerText()) === "New",
        `"New" on the day's line (${theme})`,
      );
      const after = A.locator(
        ".messages li.day-divider.with-new + li.first-unseen",
      );
      t.expect(
        (await after.evaluate(
          (e) => getComputedStyle(e, "::before").content,
        )) === "none",
        `no second line under the day's (${theme})`,
      );
    }

    // A poll with no votes: no shares on its options.
    await A.goto(APP + url);
    await A.locator(".composer-area")
      .getByRole("button", { name: /poll/i })
      .first()
      .click();
    const dialog = A.getByRole("dialog");
    await dialog.getByLabel("Question").fill("Which game?");
    await dialog.getByPlaceholder("Option 1").fill("Chess");
    await dialog.getByPlaceholder("Option 2").fill("Go");
    await dialog.getByRole("button", { name: "Send poll" }).click();
    const poll = A.locator(".messages li", { hasText: "Which game?" }).last();
    await poll.getByRole("radio", { name: "Chess" }).waitFor();
    t.expect(
      (await poll.locator(".poll-count").count()) === 0,
      "no 0% before a vote",
    );
    await poll.getByRole("radio", { name: "Chess" }).click();
    await t.until(
      async () => (await poll.locator(".poll-count").count()) === 2,
      "shares after the first vote",
    );

    // Friends: the Online tab's list has no heading of its own.
    await A.goto(APP + "/friends");
    await A.locator("#friends-panel .friend-rows").first().waitFor();
    t.expect(
      (await A.locator("#friends-panel h3").count()) === 0,
      "no heading repeating the Online tab",
    );

    // Catch up: "caught up" at most once.
    await A.goto(APP + "/");
    await A.locator(".catch-up-filters, [role=tablist]")
      .first()
      .waitFor()
      .catch(() => {});
    await A.waitForTimeout(1500);
    const times = await A.getByText("You are all caught up.", {
      exact: false,
    }).count();
    t.expect(times <= 1, `"caught up" said at most once (${times})`);
  },
};
