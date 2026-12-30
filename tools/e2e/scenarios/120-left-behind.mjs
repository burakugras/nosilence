// SPDX-License-Identifier: AGPL-3.0-only
// Nothing of what is gone stays in an app left open (ADR 0193): messages
// deleted while another page is open, and an account after someone else signed
// in from another tab of the same browser.
import { APP, api, call, freshAccount, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "left behind",
  async run(t) {
    const { A, B, a, b } = t;
    const club = await freshCommunity(a, b, "Left behind");
    const home = B.locator('nav.community-nav a[href="/"]').first();
    for (const [where, url, path] of [
      ["a channel", t.channelUrl(club), "/api/messages"],
      [
        "a conversation",
        `/messages/${t.dm.id ?? t.dm}`,
        "/api/conversation-messages",
      ],
    ]) {
      for (const page of [A, B]) await page.goto(APP + url);
      const stays = await say(A, `stays ${Date.now()}`);
      const goes = await say(A, `goes ${Date.now()}`);
      const shown = (id) => B.locator(`[data-message-id="${id}"]`);
      // Both: one sent before B was connected comes with the page asked for again.
      for (const id of [stays, goes]) await shown(id).waitFor();
      await home.click();
      await B.waitForURL(APP + "/");
      // Another community is open or none: neither tells of this one's messages.
      const told = B.waitForTimeout(1000);
      await call(`${path}/${goes}`, { method: "DELETE", cookie: a.cookie });
      await told;
      // The server gives no messages now: what shows was in memory.
      const pages = /\/api\/(channels|conversations)\/[\w-]+\/messages/;
      await B.route(pages, (route) => route.abort());
      await B.goBack();
      await shown(stays).waitFor({ timeout: 5000 });
      t.expect(
        (await shown(goes).count()) === 0,
        `a message deleted meanwhile is not in memory: ${where}`,
      );
      await B.unroute(pages);
    }

    // Two tabs: the first loses its connection while the second signs out and
    // someone else signs in there.
    const errors = [];
    const mine = { ...a };
    const other = await freshAccount("tab");
    const one = await signedInPage(A.context().browser(), mine, errors);
    await one.goto(APP + t.channelUrl());
    await one.getByRole("textbox", { name: /^Message / }).waitFor();
    let hold = true;
    await one.route("**/api/socket-token", async (route) => {
      while (hold) await new Promise((done) => setTimeout(done, 100));
      await route.continue();
    });
    await api("/api/session", { method: "DELETE", cookie: mine.cookie });
    await one.context().clearCookies();
    const two = await one.context().newPage();
    await two.goto(`${APP}/login`);
    await two.getByLabel("Email").fill(other.email);
    await two.getByLabel("Password", { exact: true }).fill(other.password);
    await two.getByRole("button", { name: "Sign in", exact: true }).click();
    const theirs = (page) =>
      page.getByRole("heading", { name: "Choose a username" });
    await theirs(two).waitFor({ timeout: 20_000 });
    hold = false;
    await theirs(one).waitFor({ timeout: 15_000 });
    t.expect(
      (await one.getByText(t.community.name).count()) === 0,
      "nothing of the first account is on the first tab",
    );
    t.expect(errors.length === 0, `no page errors (${errors.join(" | ")})`);
    await one.context().close();
  },
};
