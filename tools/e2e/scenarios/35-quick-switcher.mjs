// SPDX-License-Identifier: AGPL-3.0-only
// The quick switcher (ADR 0051): Ctrl+K opens it anywhere; letters in order
// find a channel ("quzrom" → quiz-room-…); with nothing typed it offers the
// places visited last; "@" keeps people and opens a direct conversation. A
// field on Home and an icon in a community's header open it too.
import { APP, call } from "../lib/api.mjs";

export default {
  name: "quick switcher",
  async run(t) {
    const { A } = t;
    const name = `quiz-room-${Date.now() % 100000}`;
    const { channel } = await call(
      `/api/communities/${t.community.id}/channels`,
      {
        method: "POST",
        cookie: t.a.cookie,
        body: { name, kind: "text" },
      },
    );

    try {
      await A.goto(`${APP}/`);
      // Named by its text, "Find a channel or person Ctrl+K" (ADR 0059).
      const field = A.getByRole("button", {
        name: "Find a channel or person Ctrl+K",
      });
      await field.waitFor({ timeout: 10_000 });
      await A.screenshot({ path: `${t.results}/switcher-home.png` });

      // Ctrl+K, then a few letters in order.
      await A.keyboard.press("Control+k");
      const panel = A.getByRole("dialog", { name: "Quick switcher" });
      const input = panel.getByRole("combobox", { name: "Where to?" });
      await input.waitFor({ timeout: 5_000 });
      t.expect(
        await input.evaluate((el) => el === document.activeElement),
        "the field takes the focus",
      );
      // Few letters could be in the tag of another community.
      await input.fill("quzrom");
      const first = panel.getByRole("option").first();
      await first.filter({ hasText: name }).waitFor({ timeout: 10_000 });
      t.expect(
        (await first.getAttribute("aria-selected")) === "true" &&
          (await first.textContent()).includes(t.community.name),
        "the channel comes first, with its community, and is selected",
      );
      await A.screenshot({ path: `${t.results}/switcher-typed.png` });
      await A.emulateMedia({ colorScheme: "dark" });
      await A.screenshot({ path: `${t.results}/switcher-typed-dark.png` });
      await A.emulateMedia({ colorScheme: null });
      await A.keyboard.press("Enter");
      await A.waitForURL(`**/c/${t.community.id}/${channel.id}`, {
        timeout: 10_000,
      });
      t.expect(
        (await panel.count()) === 0,
        "Enter opens the channel and closes the switcher",
      );

      // From a community's header, with nothing typed: the last places.
      await A.getByRole("button", {
        name: "Find a channel or person (Ctrl+K)",
      }).click();
      await panel
        .getByRole("option")
        .filter({ hasText: name })
        .waitFor({ timeout: 10_000 });
      t.expect(true, "the channel just visited is offered before typing");
      await A.screenshot({ path: `${t.results}/switcher-recent.png` });

      // "@": people only; Enter opens the conversation.
      await input.fill("@E2E B");
      const person = panel.getByRole("option").first();
      await person.filter({ hasText: "E2E B" }).waitFor({ timeout: 10_000 });
      t.expect(
        (await panel.getByRole("option").filter({ hasText: name }).count()) ===
          0,
        "@ leaves the channels out",
      );
      await A.keyboard.press("Enter");
      await A.waitForURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 10_000 });
      t.expect(true, "@ and Enter open the conversation");

      // Escape closes; Ctrl+K a second time too.
      await A.keyboard.press("Control+k");
      await input.waitFor({ timeout: 5_000 });
      await A.keyboard.press("Escape");
      await panel.waitFor({ state: "detached", timeout: 5_000 });
      await A.keyboard.press("Control+k");
      await input.waitFor({ timeout: 5_000 });
      await A.keyboard.press("Control+k");
      await panel.waitFor({ state: "detached", timeout: 5_000 });
      t.expect(true, "Escape and a second Ctrl+K close it");
    } finally {
      await call(`/api/channels/${channel.id}`, {
        method: "DELETE",
        cookie: t.a.cookie,
      });
    }
  },
};
