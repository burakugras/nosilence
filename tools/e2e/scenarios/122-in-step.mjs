// SPDX-License-Identifier: AGPL-3.0-only
// Two devices of one person keep in step, and an app left open over midnight
// knows which day it is (ADR 0195).
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

const list = (p) => p.getByRole("list", { name: "Messages" });

export default {
  name: "in step",
  async run(t) {
    const { A, B, a, b } = t;
    const errors = [];
    const dm = t.dm.id ?? t.dm;
    const c = await freshCommunity(a, b, "In step");
    const second = await signedInPage(A.context().browser(), { ...b }, errors);
    const rail = (p) =>
      p.locator("nav.community-nav a", { hasText: "In step" }).first();
    const unreadIn = async (p) =>
      ((await rail(p).innerText()).includes("unread") ? "channel " : "") +
      ((await p.locator(`a[href*="${dm}"]`, { hasText: /\d+ unread/ }).count())
        ? "conversation"
        : "");
    try {
      await B.goto(APP + "/friends");
      await second.goto(APP + "/friends");
      await rail(second).waitFor();
      await A.goto(APP + t.channelUrl(c));
      const word = `for both ${Date.now()}`;
      await say(A, word);
      await A.goto(APP + `/messages/${dm}`);
      await say(A, `alone ${word}`);
      await t.until(
        async () => (await unreadIn(second)) === "channel conversation",
        "the second device never showed them unread",
      );

      // Read on the first device only.
      await B.goto(APP + t.channelUrl(c));
      await list(B).getByText(word).last().waitFor();
      await t.until(
        async () => (await unreadIn(second)) === "conversation",
        "a channel read on one device stays unread on the other",
      );
      await B.goto(APP + `/messages/${dm}`);
      await list(B).getByText(word).last().waitFor();
      await t.until(
        async () => (await unreadIn(second)) === "",
        "a conversation read on one device stays unread on the other",
      );
      t.log("read on one device, read on the other");

      // The name and the language.
      const me = (path, body) =>
        call(`/api/me/${path}`, { method: "PUT", cookie: b.cookie, body });
      try {
        await me("display_name", { display_name: "In Step" });
        await second.getByText("In Step", { exact: true }).first().waitFor();
        await me("locale", { locale: "de" });
        await t.until(
          () => second.evaluate(() => document.documentElement.lang === "de"),
          "the language did not change on the other device",
        );
      } finally {
        await me("locale", { locale: "en" });
        await me("display_name", { display_name: b.user.display_name });
      }
      t.log("so do the name and the language");

      // Twenty seconds to midnight, for this page and for what the server says.
      const midnight = new Date().setHours(24, 0, 0, 0);
      const ahead = midnight - 20_000 - Date.now();
      await second.clock.install({ time: midnight - 20_000 });
      await second.route("**/api/**", async (route) => {
        const answer = await route.fetch();
        const date = new Date(Date.now() + ahead).toUTCString();
        await route.fulfill({
          response: answer,
          headers: { ...answer.headers(), date },
        });
      });
      await second.goto(APP + t.channelUrl(c));
      const time = list(second).locator(".message-head time").last();
      await time.waitFor();
      t.expect(
        /^Today/.test(await time.innerText()),
        "before midnight the message is not from today",
      );
      // The time goes on by itself; nothing is touched.
      await t.until(
        async () => /^Yesterday/.test(await time.innerText()),
        "after midnight the message is still from today",
        30_000,
      );
      t.expect(
        (await list(second)
          .getByText(/^Yesterday ·/i)
          .count()) === 1,
        "the line between days still says today",
      );
      t.log("midnight passes in an open app");
    } finally {
      await second.context().close();
    }
    t.expect(errors.length === 0, `errors: ${errors.join("; ")}`);
  },
};
