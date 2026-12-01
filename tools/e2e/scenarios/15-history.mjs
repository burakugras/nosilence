// SPDX-License-Identifier: AGPL-3.0-only
// An old message (from a pin or a search) opens with its surroundings, however
// far back; newer ones load on request; "Jump to present" brings the latest.
import { APP, call } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

/** The messages a page holds; more than this puts the first one out of the list. */
const PAGE = 50;

export default {
  name: "old messages",
  async run(t) {
    const { A, B } = t;
    const tag = `eski${Date.now().toString(36)}`;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(t.second));
    // Earlier scenarios' messages leave the sending limit's window first.
    await A.waitForTimeout(11_000);

    const first = await say(A, `ilk mesaj ${tag}`);
    await call(`/api/messages/${first}/pin`, { method: "PUT", cookie: t.a.cookie });

    // More than a page after it, under the sending limit (10 per user in any
    // 10 s, a sliding window): nine each per round, rounds 11 s apart.
    let sent = 0;
    let started = Date.now();
    for (let round = 0; sent < PAGE + 5; round++) {
      if (round > 0) await A.waitForTimeout(Math.max(0, 11_000 - (Date.now() - started)));
      started = Date.now();
      for (const page of [A, B])
        for (let i = page === A && round === 0 ? 1 : 0; i < 9 && sent < PAGE + 5; i++)
          await say(page, `dolgu ${++sent}`);
    }

    // B opens the channel: the latest page, without the first message.
    await B.reload();
    const messages = B.getByRole("list", { name: "Messages" });
    await messages.locator("li", { hasText: `dolgu ${sent}` }).waitFor();
    t.expect(
      (await messages.locator("li", { hasText: `ilk mesaj ${tag}` }).count()) === 0,
      "the first message is not in the latest page",
    );

    // The pinned bar opens it, with its surroundings, in one request.
    const asked = [];
    B.on("request", (r) => r.url().includes("around=") && asked.push(r.url()));
    await B.getByRole("button", { name: new RegExp(`^Pinned message 1 of 1, .*ilk mesaj ${tag}`) }).click();
    await messages.locator("li.flash", { hasText: `ilk mesaj ${tag}` }).waitFor({ timeout: 10_000 });
    t.expect(asked.length === 1, `one request around the message (${asked.length})`);
    await B.getByRole("button", { name: "Load newer messages" }).waitFor();

    // A new message meanwhile is not slipped into the gap; the button says so.
    await say(A, `yeni gelen ${tag}`);
    await B.getByRole("button", { name: /New messages · Jump to present/ }).waitFor({ timeout: 10_000 });
    t.expect(
      (await messages.locator("li", { hasText: `yeni gelen ${tag}` }).count()) === 0,
      "a new message is not added to an older part",
    );

    // Jump to present: the latest, with the new one, and no button.
    await B.getByRole("button", { name: /Jump to present/ }).click();
    await messages.locator("li", { hasText: `yeni gelen ${tag}` }).waitFor({ timeout: 10_000 });
    t.expect(
      (await B.getByRole("button", { name: /Jump to present/ }).count()) === 0,
      "back at the present",
    );

    // A search result that far back opens the same way.
    const box = B.getByRole("searchbox", { name: /^Search / });
    await box.fill(`ilk ${tag}`);
    await box.press("Enter");
    const results = B.getByRole("complementary", { name: "Search results" });
    await results.getByRole("status").filter({ hasText: "1 result" }).waitFor({ timeout: 10_000 });
    await results.locator(".search-hit").first().click();
    await messages.locator("li", { hasText: `ilk mesaj ${tag}` }).waitFor({ timeout: 10_000 });
    await B.getByRole("button", { name: "Close search" }).click();
  },
};
