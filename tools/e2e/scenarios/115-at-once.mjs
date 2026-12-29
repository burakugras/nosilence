// SPDX-License-Identifier: AGPL-3.0-only
// Requests that arrive at the same moment (ADR 0189): a double click, two
// people at once, a slow network that sends again. None of them may end in a
// server error, and what is left is what one after the other would leave. And
// a session signed out from elsewhere stops hearing at once, whatever it joined.
import { Socket } from "../../../client/node_modules/phoenix/priv/static/phoenix.mjs";
import {
  PHOENIX,
  api,
  befriend,
  call,
  freshAccount,
  freshCommunity,
} from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

const TIMES = 5;

const send = ([method, path, who, body]) =>
  api(path, { method, cookie: who.cookie, body });

export default {
  name: "at once",
  async run(t) {
    const { a, b } = t;
    // Someone new: friends of no one, in nothing.
    const c = await freshAccount("once");
    const page = await signedInPage(t.A.context().browser(), c, []);

    const statuses = {};
    async function together(what, requests) {
      const replies = await Promise.all(requests.map(send));
      const got = replies.map((r) => r.status);
      statuses[what] = got.join(" ");
      t.expect(
        got.every((s) => s < 500 && s !== 409),
        `${what} (${got.join(" ")})`,
      );
      return replies;
    }
    const times = (request) => Array.from({ length: TIMES }, () => request);

    await together("two people ask each other", [
      ["POST", "/api/friends", a, { user_id: c.user.id }],
      ["POST", "/api/friends", c, { user_id: a.user.id }],
    ]);
    const { friends } = await call("/api/friends", { cookie: c.cookie });
    t.expect(friends.length === 1, "and are friends");

    const opened = await together(
      "a conversation opened many times",
      times(["POST", "/api/conversations", a, { user_id: c.user.id }]),
    );
    const ids = new Set(opened.map((r) => r.json.conversation.id));
    t.expect(ids.size === 1, "is one conversation");

    const club = await freshCommunity(a, b, "At once");
    const path = `/api/communities/${club.id}`;
    const { url } = await call(`${path}/invites`, {
      method: "POST",
      cookie: a.cookie,
      body: { max_uses: 1 },
    });
    const token = new URL(url).searchParams.get("token");
    const joined = await together(
      "an invite's last use clicked many times",
      times(["POST", "/api/invites/accept", c, { token }]),
    );
    t.expect(
      joined.every((r) => r.status === 200),
      "lets the person in",
    );

    const { channel } = await call(`${path}/channels`, {
      method: "POST",
      cookie: a.cookie,
      body: { name: "short-lived", kind: "text" },
    });
    await together(
      "a channel deleted many times",
      times(["DELETE", `/api/channels/${channel.id}`, a]),
    );
    await together("kicked, banned and leaving", [
      ["DELETE", `${path}/members/${c.user.id}`, a],
      ["PUT", `${path}/bans/${c.user.id}`, a, {}],
      ["DELETE", `${path}/membership`, c],
    ]);
    t.log(JSON.stringify(statuses));

    // C's session, connected by a program that joins only the community.
    await befriend(a, c);
    await call(`${path}/bans/${c.user.id}`, {
      method: "DELETE",
      cookie: a.cookie,
    }).catch(() => {});
    const again = await call(`${path}/invites`, {
      method: "POST",
      cookie: a.cookie,
      body: {},
    });
    await call("/api/invites/accept", {
      method: "POST",
      cookie: c.cookie,
      body: { token: new URL(again.url).searchParams.get("token") },
    });
    const other = await signedInPage(t.B.context().browser(), { ...c }, []);
    const ticket = await call("/api/socket-token", {
      method: "POST",
      cookie: c.cookie,
    });
    const socket = new Socket(`${PHOENIX.replace("http", "ws")}/socket`, {
      authToken: ticket.token,
      transport: WebSocket,
      reconnectAfterMs: () => 60_000,
    });
    let closed = false;
    socket.onClose(() => (closed = true));
    socket.connect();
    await new Promise((resolve, reject) =>
      socket
        .channel(`community:${club.id}`)
        .join()
        .receive("ok", resolve)
        .receive("error", (e) => reject(new Error(JSON.stringify(e)))),
    );
    await other.evaluate(() =>
      fetch("/api/account/sessions/sign-out-others", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    await t.until(() => closed, "the signed-out session is cut off", 5000);
    socket.disconnect();
    await page.context().close();
    await other.context().close();
  },
};
