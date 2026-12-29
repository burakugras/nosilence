// SPDX-License-Identifier: AGPL-3.0-only
// Someone in a call sends the others a broken change of keys (ADR 0186): the
// change is taken back, that device starts over, and all of them hear each
// other. The change is spoiled on its way out of A's page.
import { call, freshAccount } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { heard, joinVoice } from "../lib/voice.mjs";

export default {
  name: "broken key change",
  async run(t) {
    const { A, B } = t;
    const c = t.community;
    const invite = await call(`/api/communities/${c.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    const third = await freshAccount("brokenkey");
    const C = await signedInPage(A.context().browser(), third, []);
    await call("/api/invites/accept", {
      method: "POST",
      cookie: third.cookie,
      body: { token: new URL(invite.url).searchParams.get("token") },
    });

    // Phoenix's frames: [join_ref, ref, topic, event, payload].
    let spoil = false;
    let spoiled = 0;
    const saidBy = { B: [] };
    await A.routeWebSocket(/\/socket\/websocket/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => {
        if (spoil && typeof m === "string" && m.includes('"commit"')) {
          const frame = JSON.parse(m);
          if (frame[3] === "commit") {
            spoil = false;
            spoiled++;
            frame[4].commit = Buffer.from("not a commit").toString("base64");
            m = JSON.stringify(frame);
          }
        }
        server.send(m);
      });
    });
    await B.routeWebSocket(/\/socket\/websocket/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => {
        if (typeof m === "string" && m.includes('"applied"'))
          saidBy.B.push(JSON.parse(m)[4]);
        server.send(m);
      });
    });

    await joinVoice(t, A);
    await joinVoice(t, B);
    await t.until(async () => (await heard(B)) > 0.02, "B hears A", 15_000);
    spoil = true;
    await joinVoice(t, C);
    t.expect(spoiled === 1, "A's change for C was spoiled");
    t.expect(
      saidBy.B.some((s) => s.ok === false),
      "B said that it could not follow it",
    );
    for (const [who, page] of [
      ["A", A],
      ["B", B],
      ["C", C],
    ])
      await t.until(
        async () =>
          (await page.evaluate(
            () => window.__nosilenceRoom.remoteParticipants.size,
          )) === 2 && (await heard(page)) > 0.02,
        `${who} hears the others`,
        25_000,
      );
    // The same keys for all: the code each can compare.
    const codes = [];
    for (const page of [A, B, C]) {
      await page.getByRole("button", { name: /^Voice connected:/ }).hover();
      codes.push(await page.locator(".verification-code").textContent());
    }
    t.expect(new Set(codes).size === 1, "all three show the same code");
    await C.context().close();
  },
};
