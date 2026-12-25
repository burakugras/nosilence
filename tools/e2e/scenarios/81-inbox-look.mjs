// SPDX-License-Identifier: AGPL-3.0-only
// Polish (ADR 0140): a mention shows the person's display name in the inbox
// and in search results, as in the channel; the inbox filters stay one row;
// joining a call scrolls the channel list to the people in it; the friends
// page sits in the middle of a wide window.
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "inbox look",
  async run(t) {
    const { A, B } = t;
    const aName = t.a.user.display_name;
    const word = `lighthouse${Date.now() % 100000}`;
    await A.setViewportSize({ width: 1280, height: 860 });
    await B.goto(APP + t.channelUrl());
    await say(B, `@${t.a.user.username} can you lead the ${word}?`);

    // The inbox: the display name, one row of filters.
    await A.goto(APP + t.channelUrl());
    await A.locator(".inbox-button").click();
    const panel = A.getByRole("complementary", { name: "Inbox" });
    const hit = panel.locator("li", { hasText: word });
    await hit.waitFor({ timeout: 10_000 });
    const text = await hit.locator(".search-hit-text").innerText();
    t.expect(text.includes(`@${aName}`), `the inbox says @${aName} (${text})`);
    t.expect(
      !text.includes(t.a.user.username),
      `no username in the inbox (${text})`,
    );
    const row = await panel.locator(".inbox-kinds").evaluate((r) => ({
      h: r.getBoundingClientRect().height,
      tops: new Set(
        [...r.children].map((b) => Math.round(b.getBoundingClientRect().top)),
      ).size,
    }));
    t.expect(
      row.tops === 1,
      `the filters are one row (${JSON.stringify(row)})`,
    );
    await A.getByRole("button", { name: "Close the inbox" }).click();

    // Search: the display name too.
    const search = A.getByRole("searchbox").first();
    await search.fill(word);
    await search.press("Enter");
    const found = A.locator(".search-panel li", { hasText: word }).first();
    await found.waitFor({ timeout: 10_000 });
    const said = await found.innerText();
    t.expect(
      said.includes(`@${aName}`),
      `the search hit says @${aName} (${said})`,
    );
    await A.keyboard.press("Escape");

    // A call: the channel list shows its people.
    await joinVoice(t, B);
    await joinVoice(t, A);
    await t.until(
      () =>
        A.evaluate(() => {
          const list = document.querySelector(".side-list");
          const people = document.querySelector(
            ".voice-entry.current .voice-people",
          );
          if (!people || people.children.length < 2) return false;
          const l = list.getBoundingClientRect();
          const p = people.getBoundingClientRect();
          return (
            p.top >= l.top &&
            p.bottom <= l.bottom &&
            !(list.dataset.more ?? "").includes("below")
          );
        }),
      "the people in the call are in sight in the channel list",
    );
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();

    // The friends page in the middle.
    await A.setViewportSize({ width: 1700, height: 900 });
    await A.goto(APP + "/friends");
    const gaps = await A.locator(".friends-page").evaluate((p) => {
      const r = p.getBoundingClientRect();
      const m = p.closest(".main-scroll").getBoundingClientRect();
      return [Math.round(r.left - m.left), Math.round(m.right - r.right)];
    });
    t.expect(
      Math.abs(gaps[0] - gaps[1]) <= 2,
      `the friends page is in the middle (${gaps})`,
    );
    await A.setViewportSize({ width: 1280, height: 860 });
  },
};
