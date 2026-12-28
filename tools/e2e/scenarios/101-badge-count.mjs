// SPDX-License-Identifier: AGPL-3.0-only
// A message is counted once (ADR 0175), whichever comes first: its live event
// or a list from the server that already counts it. Both orders are forced
// here: the event is held back, then the list is.
import { APP, call, freshAccount, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say, settled } from "../lib/ui.mjs";

export default {
  name: "badge count",
  async run(t) {
    const errors = [];
    const [reader, writer] = await Promise.all(
      ["bcread", "bcwrite"].map((n) => freshAccount(n)),
    );
    const browser = t.A.context().browser();
    const [mine, theirs] = await Promise.all(
      [reader, writer].map((who) => signedInPage(browser, who, errors)),
    );
    const c = await freshCommunity(reader, writer, "Counted Club");
    const { channel: news } = await call(`/api/communities/${c.id}/channels`, {
      method: "POST",
      cookie: reader.cookie,
      body: { name: "news", kind: "text" },
    });
    await call(`/api/sidebar-pins/channel/${news.id}`, {
      method: "PUT",
      cookie: reader.cookie,
    });

    const rename = (name) =>
      call(`/api/channels/${c.voice.id}`, {
        method: "PATCH",
        cookie: reader.cookie,
        body: { name },
      });

    try {
      // New messages reach the reader's app only when let through.
      let holding = false;
      const held = [];
      await mine.routeWebSocket(/\/socket/, (ws) => {
        const server = ws.connectToServer();
        server.onMessage((data) => {
          if (holding && /"(message_created|notify)"/.test(String(data)))
            held.push(() => ws.send(data));
          else ws.send(data);
        });
      });
      await mine.goto(APP + t.channelUrl(c));
      const side = mine.getByRole("navigation", { name: `${c.name} channels` });
      const row = (n) =>
        side.getByRole("link", {
          name: `#news, ${n === 1 ? "1 mention, " : `${n} mentions, `}${n} unread`,
          exact: true,
        });
      await side.getByRole("link", { name: "#news" }).waitFor();
      await settled(mine);
      await theirs.goto(`${APP}/c/${c.id}/${news.id}`);

      // The list first: a renamed channel makes the app ask for it again.
      holding = true;
      await say(theirs, `@${reader.username} one`);
      await rename("later");
      await row(1).waitFor({ timeout: 10_000 });
      await t.until(() => held.length >= 2, "both events are held");
      holding = false;
      held.splice(0).forEach((send) => send());
      await settled(mine);
      await mine.waitForTimeout(500);
      t.expect(
        (await row(1).count()) === 1,
        "an event for a message already counted adds nothing",
      );

      // The event first: the list was made before the message.
      const path = `**/api/communities/${c.id}`;
      let answer;
      const asked = new Promise((r) => (answer = r));
      let release;
      const free = new Promise((r) => (release = r));
      await mine.route(path, async (route) => {
        const response = await route.fetch();
        answer();
        await free;
        await route.fulfill({ response });
      });
      await rename("last");
      await asked;
      await say(theirs, `@${reader.username} two`);
      await row(2).waitFor({ timeout: 10_000 });
      release();
      await side.getByRole("link", { name: /^last chat/ }).waitFor();
      await settled(mine);
      t.expect(
        (await row(2).count()) === 1,
        "a list made before a message does not take it off again",
      );
      await mine.unroute(path);

      // The pinned channel, the community and the channel say the same.
      const said = async () => {
        const marked = mine.getByRole("link", { name: /news|Counted Club/ });
        const texts = await marked.allTextContents();
        return texts.map(
          (text) => /\d+/.exec(text.replace("Counted Club", ""))?.[0],
        );
      };
      t.expect(
        String(await said()) === "2,2,2",
        `every badge says two: ${await said()}`,
      );
      await mine.screenshot({ path: `${t.results}/badge-count.png` });
    } finally {
      await mine.context().close();
      await theirs.context().close();
    }
    t.expect(errors.length === 0, `no page errors: ${errors.slice(0, 3)}`);
  },
};
