// SPDX-License-Identifier: AGPL-3.0-only
// A member's changed app seals nonsense with the right key (ADR 0191). The
// server cannot read it; everyone else's channel must go on as if nothing was.
// And one that floods the live connection is cut off; the app never is.
import { APP, PHOENIX, call } from "../lib/api.mjs";

const ID = "00000000-0000-4000-8000-000000000001";
const file = (more) => ({
  id: ID,
  name: "f",
  type: "image/png",
  size: 5,
  key: "",
  iv: "",
  ...more,
});

/**
 * What travels inside instead of `{ v: 1, t: "…" }`. Few messages, each with
 * several faults: ten in ten seconds is the most an account may send.
 */
const BROKEN = {
  "a text that is none": { v: 1, t: { a: 1 } },
  "no text, and files that are no list": { v: 1, a: { 0: "x" } },
  "a text, and nothing else as it should be": {
    v: 1,
    t: "https://example.com",
    a: [
      null,
      7,
      { id: ID },
      file({ name: { x: 1 }, width: "wide", height: -5 }),
    ],
    p: { 0: "x" },
    f: { n: "x", at: "never" },
    l: { u: "https://example.com", t: "x", i: { id: ID, type: 5 } },
  },
  "marks in marks": { v: 1, t: "**a ".repeat(4000) + "**".repeat(4000) },
};

export default {
  name: "broken content",
  async run(t) {
    const { A, B } = t;
    const path = `/api/channels/${t.community.text.id}/messages`;
    // A's app seals; what goes in is swapped at the last moment, and what
    // comes out is sent by hand, so that A's own page stays as it is.
    await A.addInitScript(() => {
      // The page is shared with later scenarios, which also open about:blank.
      if (!crypto.subtle) return;
      const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
      crypto.subtle.encrypt = (how, key, data) => {
        const put = window.__inside;
        window.__inside = undefined;
        return encrypt(how, key, put ? new TextEncoder().encode(put) : data);
      };
    });
    await A.goto(APP + t.channelUrl());
    const box = A.getByRole("textbox", { name: /^Message / });
    await box.waitFor({ timeout: 15_000 });
    await t.B.goto(APP + "/friends");
    let body;
    await A.route(`**${path}`, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      body = route.request().postDataJSON();
      return route.abort();
    });
    for (const [what, inside] of Object.entries(BROKEN)) {
      body = undefined;
      await A.evaluate((s) => (window.__inside = s), JSON.stringify(inside));
      await box.fill("x");
      await box.press("Enter");
      await t.until(() => body, `sealed: ${what}`);
      await call(path, { method: "POST", cookie: t.a.cookie, body });
    }
    await A.unroute(`**${path}`);
    const text = `still fine ${Date.now()}`;
    await box.fill(text);
    await box.press("Enter");
    await B.goto(APP + t.channelUrl());
    try {
      await B.getByText(text).waitFor({ timeout: 20_000 });
    } finally {
      await B.screenshot({ path: `${t.results}/broken-content.png` });
    }
    t.expect(true, "the channel opens, with what came after the nonsense");
    t.expect(
      (await A.getByText(text).count()) > 0,
      "so it does where the messages came in live",
    );

    for (const [what, flood] of [
      [
        "messages without end",
        (ws) => {
          for (let i = 0; i < 2000; i++)
            ws.send(JSON.stringify([null, `${i}`, "phoenix", "heartbeat", {}]));
        },
      ],
      ["a message without end", (ws) => ws.send("x".repeat(600_000))],
    ]) {
      const { token } = await call("/api/socket-token", {
        method: "POST",
        cookie: t.a.cookie,
      });
      const ws = new WebSocket(
        `${PHOENIX.replace("http", "ws")}/socket/websocket?vsn=2.0.0`,
        ["phoenix", `base64url.bearer.phx.${btoa(token).replace(/=/g, "")}`],
      );
      let closed = false;
      ws.onclose = () => (closed = true);
      await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = () => reject(new Error("no connection"));
      });
      ws.onerror = null;
      flood(ws);
      await t.until(() => closed, `cut off: ${what}`, 5000);
    }
  },
};
