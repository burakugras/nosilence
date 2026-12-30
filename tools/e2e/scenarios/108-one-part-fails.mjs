// SPDX-License-Identifier: AGPL-3.0-only
// A failure stays in its part (ADR 0183): a page that cannot be drawn says so
// while the call and the rest go on, and comes back; a call whose code does
// not load ends with a word, and the next try works.
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

const connected = (page) =>
  page.getByRole("button", { name: /^Voice connected:/ });

export default {
  name: "one part fails",
  async run(t) {
    const { A, B } = t;

    // In a call, the friends list comes back as nonsense.
    await joinVoice(t, B);
    const nonsense = async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      for (const k of Object.keys(json))
        if (Array.isArray(json[k])) json[k] = [{ user: null }];
      // One still on its way when the route is taken off is answered by then.
      await route.fulfill({ response, json }).catch(() => {});
    };
    await B.getByRole("link", { name: /^Home(,|$)/ })
      .first()
      .click();
    await settled(B);
    await B.route("**/api/friends", nonsense);
    await B.locator(".sidebar")
      .getByRole("link", { name: /^Friends/ })
      .click();
    const broken = B.locator(".main .broken-part");
    await broken.waitFor({ timeout: 10_000 });
    await B.screenshot({ path: `${t.results}/one-part-fails.png` });
    t.expect(await connected(B).isVisible(), "the call goes on");
    await B.unroute("**/api/friends", nonsense);
    await B.locator(".sidebar")
      .getByRole("link", { name: "Catch up", exact: true })
      .click();
    await broken.waitFor({ state: "detached" });
    t.expect(await connected(B).isVisible(), "the call is still there");

    // The call's code does not come, three times.
    let asked = 0;
    const lost = (route) => {
      asked++;
      return route.abort();
    };
    await A.goto(APP + t.channelUrl());
    await settled(A);
    await A.route(/VoiceRoom-[^/]*\.js/, lost);
    const join = A.locator(".side-list").getByRole("button", {
      name: /^Join /,
    });
    await join.first().click();
    await A.getByText(/^The call ended because of a problem/).waitFor({
      timeout: 15_000,
    });
    t.expect(asked >= 2, `it was asked for again: ${asked}`);
    t.expect(
      await A.locator(".composer textarea").isVisible(),
      "the channel is still there",
    );
    await A.unroute(/VoiceRoom-[^/]*\.js/, lost);
    await join.first().click();
    await connected(A).waitFor({ timeout: 20_000 });
  },
};
