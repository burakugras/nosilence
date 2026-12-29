// SPDX-License-Identifier: AGPL-3.0-only
// The server away for a while (ADR 0185): what could not be loaded says so and
// comes by itself when the server is back. Never "you are signed out", "there
// is no such community" or "you have no friends" for not having heard.
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";

const AWAY = {
  status: 502,
  contentType: "text/html",
  body: "<html>502</html>",
};

export default {
  name: "server away",
  async run(t) {
    const { A } = t;
    const c = t.community;
    let away = false;
    const only = { path: /./ };
    await A.route("**/api/**", (route) =>
      away && only.path.test(new URL(route.request().url()).pathname)
        ? route.fulfill(AWAY)
        : route.fallback(),
    );
    // The live connection, to cut it later.
    const lines = [];
    await A.routeWebSocket(/\/socket\/websocket/, (ws) => {
      ws.connectToServer();
      lines.push(ws);
    });
    const failed = A.getByText("This could not be loaded").first();

    const opened = async (what, path, back, wrong) => {
      only.path = what;
      away = true;
      await A.goto(APP + path);
      await failed.waitFor({ timeout: 15_000 });
      for (const words of wrong)
        t.expect(
          (await A.getByText(words).count()) === 0,
          `${path} does not say ${words}`,
        );
      away = false;
      await back.first().waitFor({ timeout: 15_000 });
      t.expect((await failed.count()) === 0, `${path} came by itself`);
    };

    // Who is signed in.
    await opened(/^\/api\/me$/, "/", A.locator("nav.community-nav"), [
      "Forgot your password?",
    ]);
    // A community, its lobby.
    await opened(
      /^\/api\/communities\/[^/]+$/,
      `/c/${c.id}`,
      A.locator(".lobby-name"),
      [/does not exist/],
    );
    // Home, Friends and a new group.
    await opened(/^\/api\/places$/, "/", A.locator(".catch-up-card"), [
      /Looking at what is new/,
    ]);
    await opened(
      /^\/api\/friends$/,
      "/friends",
      A.locator(".friend-chips, .friend-card"),
      [/No friends yet/],
    );
    await opened(/^\/api\/friends$/, "/messages", A.getByLabel(/Group name/), [
      /needs at least two friends/,
    ]);

    // Gone for a moment only: nothing is seen of it.
    let refused = 0;
    const blink = (route) =>
      refused++ < 2 ? route.fulfill(AWAY) : route.fallback();
    await A.route("**/api/friends", blink);
    await A.goto(APP + "/friends");
    await A.locator(".friend-chips, .friend-card").first().waitFor();
    t.expect(refused >= 2, "it was away");
    t.expect((await failed.count()) === 0, "a moment away is not noticed");
    await A.unroute("**/api/friends", blink);

    // An open community stays while its live connection starts anew.
    await A.goto(APP + t.channelUrl());
    await settled(A);
    const box = A.locator(".composer textarea");
    await box.waitFor();
    const joined = A.waitForRequest(/\/api\/communities\/[^/]+$/, {
      timeout: 20_000,
    });
    only.path = /^\/api\/communities/;
    away = true;
    lines.forEach((l) => l.close());
    await joined;
    // Asked three times by now, each answered with an error.
    await A.waitForTimeout(3000);
    t.expect(await box.isVisible(), "the open channel stays");
    t.expect((await failed.count()) === 0, "and says nothing of it");
    away = false;
  },
};
