// SPDX-License-Identifier: AGPL-3.0-only
// Channels are made ready before they are opened (ADR 0192), and that weakens
// nothing: what is ready is not read, what is deleted is not kept, and neither
// being removed nor a session ended elsewhere leaves anything on the screen.
import { APP, call, freshAccount, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "ready channels",
  async run(t) {
    const { a, A } = t;
    const c = await freshAccount("ready");
    const browser = A.context().browser();
    const errors = [];
    const C = await signedInPage(browser, c, errors);
    const club = await freshCommunity(a, c, "Ready");
    const path = `/api/communities/${club.id}`;
    const channels = {};
    for (const name of ["one", "two"])
      channels[name] = (
        await call(`${path}/channels`, {
          method: "POST",
          cookie: a.cookie,
          body: { name, kind: "text" },
        })
      ).channel;
    const said = {};
    for (const [name, channel] of Object.entries(channels)) {
      await A.goto(APP + t.channelUrl(club, channel));
      said[name] = [
        await say(A, `first of ${name}`),
        await say(A, `last of ${name}`),
      ];
    }

    const asked = [];
    C.on("response", (r) => {
      const id = /\/channels\/([\w-]+)\/messages/.exec(r.url())?.[1];
      if (id && r.request().method() === "GET") asked.push(id);
    });
    await C.goto(APP + t.channelUrl(club));
    await t.until(
      () => Object.values(channels).every((ch) => asked.includes(ch.id)),
      "the other channels are asked for before they are opened",
    );
    const listed = (await call(path, { cookie: c.cookie })).channels;
    const unread = Object.values(channels).map(
      (ch) => listed.find((l) => l.id === ch.id).unread,
    );
    t.expect(
      unread.every((n) => n === 2),
      `and stay unread (${unread})`,
    );

    await call(`/api/messages/${said.two[0]}`, {
      method: "DELETE",
      cookie: a.cookie,
    });
    // From here on the server gives no messages: what shows was there.
    await C.waitForTimeout(500);
    await C.route("**/api/channels/*/messages*", (route) =>
      route.request().method() === "GET" ? route.abort() : route.continue(),
    );
    const list = C.getByRole("list", { name: "Messages" });
    const open = (ch) => C.locator(`a[href$="${ch.id}"]`).first().click();
    await open(channels.one);
    await list.getByText("last of one").waitFor({ timeout: 5000 });
    await open(channels.two);
    await list.getByText("last of two").waitFor({ timeout: 5000 });
    t.expect(
      (await C.getByText("first of two").count()) === 0,
      "a message deleted meanwhile is not shown",
    );

    // Removed while looking at something else, then back to where they were.
    await C.locator('nav.community-nav a[href="/"]').first().click();
    await C.waitForURL(APP + "/");
    await call(`${path}/members/${c.user.id}`, {
      method: "DELETE",
      cookie: a.cookie,
    });
    await C.locator(`nav.community-nav a[href*="${club.id}"]`).waitFor({
      state: "detached",
      timeout: 10_000,
    });
    await C.goBack();
    await C.waitForTimeout(1000);
    t.expect(
      (await C.getByText("last of two").count()) === 0,
      "nothing of a community is left once removed from it",
    );

    // Signed out from another device.
    const other = { ...c };
    const D = await signedInPage(browser, other, errors);
    await call("/api/account/sessions/sign-out-others", {
      method: "POST",
      cookie: other.cookie,
    });
    await C.waitForURL("**/login", { timeout: 15_000 });
    await C.getByLabel("Email").waitFor();
    t.expect(
      await D.locator("nav.community-nav").isVisible(),
      "the device that did it stays signed in",
    );
    t.expect(errors.length === 0, `no page errors (${errors.join(" | ")})`);
    await C.context().close();
    await D.context().close();
  },
};
