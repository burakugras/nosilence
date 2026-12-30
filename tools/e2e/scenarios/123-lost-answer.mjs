// SPDX-License-Identifier: AGPL-3.0-only
// An answer lost on the way: the message is there once (ADR 0196).

import { APP } from "../lib/api.mjs";

export default {
  name: "lost answer",
  async run(t) {
    const { A, B } = t;
    const path = `**/api/channels/${t.community.text.id}/messages`;
    await A.goto(APP + t.channelUrl());
    await B.goto(APP + t.channelUrl());
    const box = A.getByRole("textbox", { name: /^Message / });
    await box.waitFor();
    const rows = (p, w) =>
      p
        .getByRole("list", { name: "Messages" })
        .locator("li", { hasText: w })
        .count();
    let lose = 0;
    await A.route(path, async (route) => {
      if (route.request().method() !== "POST" || lose === 0)
        return route.continue();
      lose--;
      // The server gets it; what it answers does not arrive.
      await route.fetch();
      return route.abort();
    });

    // Lost once: the app asks again by itself, and nobody notices.
    const one = `lost once ${Date.now()}`;
    lose = 1;
    await box.fill(one);
    await box.press("Enter");
    await t.until(async () => (await box.inputValue()) === "", "the box stays");
    await t.until(async () => (await rows(B, one)) > 0, "B never got it");

    // Lost each time: the text stays, and sending it again makes no second.
    const all = `lost each time ${Date.now()}`;
    lose = 3;
    await box.fill(all);
    await box.press("Enter");
    await A.getByText(/could not (connect|reach)|couldn.t connect/i)
      .first()
      .waitFor();
    t.expect((await box.inputValue()) === all, "the text is gone from the box");
    await box.press("Enter");
    await t.until(
      async () => (await box.inputValue()) === "",
      "not sent again",
    );

    for (const p of [A, B]) {
      await p.reload();
      await t.until(
        async () => (await rows(p, all)) > 0,
        "the message is gone",
      );
      t.expect((await rows(p, one)) === 1, "lost once: it is there twice");
      t.expect((await rows(p, all)) === 1, "sent again: it is there twice");
    }
    await A.unroute(path);
  },
};
