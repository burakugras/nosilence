// SPDX-License-Identifier: AGPL-3.0-only
// The help (ADR 0137) and the quick switcher at once (ADR 0136). F1 opens
// the help with its box focused; a word finds a feature and Enter opens its
// settings. The button by the app's name opens it too. Ctrl+K opens the
// switcher already full: an arrow pressed at once moves.
import { APP } from "../lib/api.mjs";

export default {
  name: "help",
  async run(t) {
    const { A } = t;
    await A.goto(APP + t.channelUrl());
    await A.locator("form.composer, .composer-area").first().waitFor({ timeout: 15_000 });
    // Loaded behind soon after signing in.
    await A.waitForTimeout(2_000);

    // Ctrl+K: typed and moved at once.
    await A.keyboard.press("Control+k");
    await A.keyboard.type("gen");
    const box = A.getByRole("combobox", { name: "Where to?" });
    const first = await box.getAttribute("aria-activedescendant");
    await A.keyboard.press("ArrowDown");
    t.expect(
      (await box.getAttribute("aria-activedescendant")) !== first,
      "an arrow pressed at once moves",
    );
    await A.keyboard.press("Escape");

    // F1: the help, its box focused; "theme" and Enter open Appearance.
    await A.keyboard.press("F1");
    const help = A.getByRole("dialog", { name: "Help" });
    await help.waitFor({ timeout: 5_000 });
    t.expect(
      await help
        .getByRole("combobox", { name: "Look for a feature" })
        .evaluate((el) => el === document.activeElement),
      "the help's box is focused",
    );
    await A.keyboard.type("theme");
    await A.keyboard.press("Enter");
    await help.waitFor({ state: "detached", timeout: 5_000 });
    await A.getByRole("dialog", { name: "Settings" })
      .getByRole("heading", { name: "Appearance" })
      .first()
      .waitFor({ timeout: 5_000 });
    await A.keyboard.press("Escape");

    // The button by the app's name.
    await A.getByRole("button", { name: "Help: what Nosilence can do (F1)" }).click();
    await help.waitFor({ timeout: 5_000 });
    t.expect(
      (await help.getByRole("group", { name: "Voice and calls" }).count()) === 1,
      "without a word, the features in groups",
    );
    await A.keyboard.press("Escape");
    await help.waitFor({ state: "detached", timeout: 5_000 });
  },
};
