// SPDX-License-Identifier: AGPL-3.0-only
// "B is typing…" shows while B types and goes after (ADR 0022).
import { APP } from "../lib/api.mjs";

export default {
  name: "typing",
  async run(t) {
    const { A, B } = t;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl());
    await B.getByRole("textbox", { name: /^Message / }).pressSequentially(
      "typing something",
      {
        delay: 60,
      },
    );
    const indicator = A.locator(".typing-indicator");
    await t.until(
      async () =>
        (await indicator.textContent()).includes(
          `${t.b.user.display_name} is typing`,
        ),
      "A sees that B is typing",
      5000,
    );
    await t.until(
      async () => (await indicator.textContent()).trim() === "",
      "the indicator goes once B stops",
      6000,
    );
    await B.getByRole("textbox", { name: /^Message / }).fill("");
  },
};
