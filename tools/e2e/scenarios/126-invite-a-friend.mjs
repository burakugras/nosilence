// SPDX-License-Identifier: AGPL-3.0-only
// "Invite people" lists the friends who are not in the community; one press
// sends one of them a link of their own as a sealed message, which opens in
// the app and lets that one person in (ADR 0199).
import {
  APP,
  account,
  api,
  call,
  directConversation,
  madeCommunities,
} from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { settled } from "../lib/ui.mjs";

export default {
  name: "invite a friend",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const c = await account("c");
    const C = await signedInPage(A.context().browser(), c, []);
    const talk = await directConversation(t.a, t.b);
    // With nobody else in it: the friend is the first to come.
    const { community: k } = await call("/api/communities", {
      method: "POST",
      cookie: t.a.cookie,
      body: { name: `E2E invite ${tag}` },
    });
    madeCommunities.push({ id: k.id, cookie: t.a.cookie });
    const { channels } = await call(`/api/communities/${k.id}`, {
      cookie: t.a.cookie,
    });
    const place = { id: k.id, text: channels.find((h) => h.kind === "text") };
    const bName = t.b.user.display_name;

    // What the app sends: neither the link nor the community's name.
    const bodies = [];
    const watch = (r) => {
      if (r.method() === "POST" && r.url().includes("/messages"))
        bodies.push(r.postData() ?? "");
    };
    A.on("request", watch);

    await B.goto(`${APP}/messages/${talk}`);
    await A.goto(APP + t.channelUrl(place));
    await A.locator(".conversation-start")
      .getByRole("button", { name: "Invite people" })
      .click();
    const dialog = A.getByRole("dialog", { name: /^Invite people to/ });
    const friends = dialog.getByRole("list", {
      name: "Friends you can invite",
    });
    const invite = friends.getByRole("button", {
      name: `Invite: ${bName}`,
      exact: true,
    });
    await invite.waitFor({ timeout: 10_000 });
    await settled(A);
    for (const theme of ["dark", "light"]) {
      await setLook(A, theme, "violet");
      await settled(A);
      const broken = await axeViolations(A, ".invite-dialog");
      t.expect(
        broken.length === 0,
        `${theme}: ${broken.join("; ") || "no rule broken"}`,
      );
      await A.screenshot({ path: `${t.results}/126-invite-${theme}.png` });
    }
    const size = A.viewportSize();
    await A.setViewportSize({ width: 380, height: 640 });
    await settled(A);
    const over = await dialog
      .locator(".invite-dialog")
      .evaluate((d) => d.scrollWidth - d.clientWidth);
    await A.setViewportSize(size);
    t.expect(over <= 0, `nothing is cut off in a narrow window (${over} px)`);
    await invite.click();
    await friends
      .getByRole("button", { name: `Invited: ${bName}`, exact: true })
      .waitFor({ timeout: 10_000 });
    A.off("request", watch);
    t.expect(
      bodies.length === 1 && !/invite\?token|E2E invite/.test(bodies[0]),
      `one sealed message, its words unreadable (${bodies.length})`,
    );
    const { invites } = await call(`/api/communities/${k.id}/invites`, {
      cookie: t.a.cookie,
    });
    t.expect(
      invites.filter((i) => i.max_uses === 1).length === 1,
      "one link of one use was made",
    );

    // The friend gets it, and it opens in the same window.
    const link = B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: k.name })
      .getByRole("link", { name: /invite\?token=/ });
    await link.waitFor({ timeout: 10_000 });
    const token = new URL(await link.getAttribute("href")).searchParams.get(
      "token",
    );
    await link.click();
    await B.waitForURL(/\/invite\?token=/, { timeout: 5_000 });
    await B.getByRole("button", { name: /^Join/ }).click();
    await B.waitForURL(new RegExp(`/c/${k.id}`), { timeout: 10_000 });

    // The window still open says so, and the link lets nobody else in.
    await friends
      .getByRole("button", { name: `Joined: ${bName}`, exact: true })
      .waitFor({ timeout: 10_000 });
    await A.screenshot({ path: `${t.results}/126-joined.png` });
    const second = await api("/api/invites/accept", {
      method: "POST",
      cookie: c.cookie,
      body: { token },
    });
    t.expect(second.status >= 400, `used up for others (${second.status})`);
    await C.context().close();

    // Opened again, the friend is no longer among those to invite.
    await A.keyboard.press("Escape");
    await A.locator(".conversation-start")
      .getByRole("button", { name: "Invite people" })
      .click();
    await dialog
      .locator(".invite-friends li, p.muted", { hasText: /\w/ })
      .first()
      .waitFor();
    t.expect(
      (await dialog.getByRole("button", { name: `: ${bName}` }).count()) === 0,
      "someone in the community is not listed",
    );
    await A.keyboard.press("Escape");
  },
};
