// SPDX-License-Identifier: AGPL-3.0-only
// A server that lies about who wrote a message: one given another author, and
// one that was never sealed. Neither shows as that person's words (ADR 0202).
import { APP } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "who wrote it",
  async run(t) {
    const errors = [];
    const tag = Date.now().toString(36);
    const P = await signedInPage(t.A.context().browser(), t.a, errors);
    await P.goto(APP + t.channelUrl());
    await say(P, `mine ${tag}`);
    await say(P, `handed on ${tag}`);
    await say(P, `laid bare ${tag}`);

    const other = {
      id: t.b.user.id,
      display_name: t.b.user.display_name,
      avatar: null,
    };
    await P.route(/\/api\/channels\/[^/]+\/messages(\?|$)/, async (r) => {
      if (r.request().method() !== "GET") return r.continue();
      const response = await r.fetch();
      const json = await response.json();
      const [handed, bare] = json.messages.slice(-2);
      handed.author = other;
      bare.author = other;
      delete bare.ciphertext;
      bare.text = `never said ${tag}`;
      await r.fulfill({ response, json });
    });
    await P.goto(APP + t.channelUrl());
    const list = P.getByRole("list", { name: "Messages" });
    await list.getByText(`mine ${tag}`).waitFor();
    t.expect(true, "a true message shows");
    t.expect(
      (await list.getByText(`handed on ${tag}`).count()) === 0,
      "a message given another author does not show as theirs",
    );
    t.expect(
      (await list.getByText(`never said ${tag}`).count()) === 0,
      "words that were never sealed do not show as theirs",
    );
    t.expect(
      (await list.getByText("could not be confirmed who").count()) === 2,
      "both say why",
    );
    t.expect(errors.length === 0, `no page errors (${errors})`);
    await P.context().close();
  },
};
