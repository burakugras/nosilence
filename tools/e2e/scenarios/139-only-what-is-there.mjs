// SPDX-License-Identifier: AGPL-3.0-only
// What is new, and what is there (ADR 0214): someone who joins is not told of
// what was written before them, and a message deleted while this app was away
// leaves the screen once it is back, however far up it is.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "only what is there",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const c = await freshCommunity(t.a, t.b, `E2E there ${tag}`);
    await call(`/api/communities/${c.id}/membership`, {
      method: "DELETE",
      cookie: t.b.cookie,
      body: {},
    });

    // Written before B is there, to everyone who was.
    await A.goto(APP + t.channelUrl(c));
    const first = await say(A, `@everyone long ago ${tag}`);
    await new Promise((r) => setTimeout(r, 1100));
    const invite = await call(`/api/communities/${c.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    await call("/api/invites/accept", {
      method: "POST",
      cookie: t.b.cookie,
      body: { token: new URL(invite.url).searchParams.get("token") },
    });
    await B.goto(`${APP}/c/${c.id}`);
    const channel = B.getByRole("link", { name: /general/ }).first();
    await channel.waitFor({ timeout: 15_000 });
    const badge = channel.locator(".unread-count");
    t.expect(
      (await badge.count()) === 0,
      "what was written before they joined is not news",
    );
    await say(A, `@everyone welcome ${tag}`);
    await badge.filter({ hasText: /^1$/ }).waitFor({ timeout: 10_000 });
    t.expect(true, "what is written now is");

    // More than a page after them (webhooks: 30 a minute each).
    const hooks = [];
    for (const name of ["Fill 1", "Fill 2"])
      hooks.push(
        await call(`/api/channels/${c.text.id}/webhooks`, {
          method: "POST",
          cookie: t.a.cookie,
          body: { name },
        }),
      );
    for (let i = 1; i <= 54; i++)
      await call(new URL(hooks[i % 2].url).pathname, {
        method: "POST",
        body: { content: `fill ${i}` },
      });

    // The live connection, to cut it: a browser set offline keeps the one it has.
    let away = false;
    const lines = [];
    await B.routeWebSocket(/\/socket\/websocket/, (ws) => {
      if (away) return void ws.close();
      ws.connectToServer();
      lines.push(ws);
    });
    await B.goto(APP + t.channelUrl(c));
    const list = B.getByRole("list", { name: "Messages" });
    const old = list.locator("li", { hasText: `long ago ${tag}` });
    await list.locator("li", { hasText: "fill 54" }).waitFor();
    await t.until(async () => {
      if (await old.count()) return true;
      const more = B.getByRole("button", { name: "Load older messages" });
      if (await more.count()) await more.click().catch(() => {});
      return false;
    }, "the older part is loaded");

    // Away while it is deleted.
    const notice = B.locator(".connection-notice");
    away = true;
    for (const line of lines) await line.close().catch(() => {});
    await notice.waitFor({ timeout: 15_000 });
    await call(`/api/messages/${first}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
    t.expect((await old.count()) === 1, "nothing said so yet");
    away = false;
    await notice.waitFor({ state: "detached", timeout: 20_000 });
    await old.waitFor({ state: "detached", timeout: 10_000 });
    t.expect(
      (await list.locator("li", { hasText: `welcome ${tag}` }).count()) === 1,
      "the rest of the older part is still there",
    );
  },
};
