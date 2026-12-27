// SPDX-License-Identifier: AGPL-3.0-only
// A direct message arrives live, with the unread count on Home (ADR 0015).
import { APP } from "../lib/api.mjs";

export default {
  name: "direct messages",
  async run(t) {
    const { A, B } = t;
    await B.goto(APP + t.channelUrl());
    await A.goto(`${APP}/messages/${t.dm}`);
    const text = `direct hello ${Date.now()}`;
    const composer = A.getByRole("textbox", { name: /^Message / });
    await composer.fill(text);
    await composer.press("Enter");
    // B is elsewhere: Home shows unread; opening the conversation shows the message.
    const home = B.getByRole("navigation", { name: "Communities" }).getByRole(
      "link",
      { name: /^Home, \d+ unread/ },
    );
    await home.waitFor({ timeout: 10_000 });
    await B.goto(`${APP}/messages/${t.dm}`);
    await B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: text })
      .waitFor({ timeout: 10_000 });
    // Read: its row has no count. (Home's own could be another conversation's.)
    await B.locator(".side-list")
      .getByRole("link", { name: t.a.user.display_name, exact: true })
      .waitFor({ timeout: 10_000 });
  },
};
