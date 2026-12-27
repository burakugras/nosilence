// SPDX-License-Identifier: AGPL-3.0-only
// A notification level of its own stays in sight (ADR 0115): a channel set to
// "Only mentions" keeps its bell on its row, quietly, with the level as its
// tip; a timed one says until when. A conversation set to "Nothing" fades in
// the list with its mark, and comes back when set to all messages again.
import { APP, freshCommunity } from "../lib/api.mjs";

export default {
  name: "levels",
  async run(t) {
    const { A } = t;
    const c = await freshCommunity(t.a, t.b, `Levels ${Date.now().toString(36)}`);
    await A.goto(APP + t.channelUrl(c));
    const entry = A.locator("li.channel-entry", {
      has: A.getByRole("link", { name: /^#general/ }),
    });
    const bell = entry.getByRole("button", { name: /^Notifications for/ });

    async function pick(button, level, duration) {
      await button.click();
      const menu = A.getByRole("dialog", { name: /^Notifications for/ });
      await menu.getByText(level, { exact: true }).click();
      if (duration) await menu.getByText(duration, { exact: true }).click();
      await menu.getByRole("button", { name: "Save" }).click();
      await menu.waitFor({ state: "hidden" });
    }

    // Before: the bell only on hover.
    await A.mouse.move(0, 0);
    t.expect(
      (await bell.evaluate((b) => getComputedStyle(b).opacity)) === "0",
      "a channel at its default hides its bell",
    );

    await entry.hover();
    await pick(bell, "Only mentions");
    await A.mouse.move(0, 0);
    await A.locator("li.channel-entry.has-level").waitFor();
    const opacity = Number(await bell.evaluate((b) => getComputedStyle(b).opacity));
    t.expect(opacity > 0.5 && opacity < 1, `its own level keeps the bell in sight: ${opacity}`);
    t.expect(
      (await bell.getAttribute("title")) === "Only mentions",
      `the bell says the level: ${await bell.getAttribute("title")}`,
    );
    t.expect(
      (await bell.getAttribute("aria-label")).endsWith(", Only mentions"),
      "and its name says it too",
    );

    await pick(bell, "Nothing", "1 hour");
    await A.waitForFunction(
      () => /^Nothing, until \d/.test(document.querySelector("li.has-level .channel-bell")?.title),
    );
    const timed = await bell.getAttribute("title");
    // An hour from late evening ends tomorrow: then the day comes first.
    t.expect(
      /^Nothing, until (\d{1,2} \w+ \d{4}, )?\d{1,2}:\d{2}/.test(timed),
      `a timed level says its end: ${timed}`,
    );

    await pick(bell, "Default");
    await A.locator("li.channel-entry.has-level").waitFor({ state: "detached" });

    // A conversation: muted fades in the list, with its mark.
    await A.goto(`${APP}/messages/${t.dm}`);
    const header = A.getByRole("button", { name: /^Notifications for/ }).first();
    try {
      await pick(header, "Nothing");
      const row = A.locator(`a.side-item[href="/messages/${t.dm}"]`);
      await A.locator(`a.side-item.muted[href="/messages/${t.dm}"]`).waitFor();
      t.expect(
        (await row.locator(".visually-hidden").textContent()).endsWith(", Nothing"),
        `the muted conversation's name says so: ${await row.textContent()}`,
      );
      t.expect((await row.locator(".level-mark").count()) === 1, "and it has its mark");
    } finally {
      await pick(header, "All messages");
    }
    await A.locator(`a.side-item[href="/messages/${t.dm}"] .level-mark`).waitFor({
      state: "detached",
    });
  },
};
