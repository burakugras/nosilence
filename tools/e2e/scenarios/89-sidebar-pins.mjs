// SPDX-License-Identifier: AGPL-3.0-only
// Places pinned to the sidebar (ADR 0161): a channel from its bell, a person
// from a right click; they are there from any community, count new messages,
// open with one click, move with the keys and by dragging, and come off.
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { say, settled } from "../lib/ui.mjs";

export default {
  name: "sidebar pins",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const clear = async () => {
      const { pins } = await call("/api/sidebar-pins", { cookie: t.a.cookie });
      for (const p of pins)
        await call(`/api/sidebar-pins/${p.type}/${p.id}`, {
          method: "DELETE",
          cookie: t.a.cookie,
        });
    };
    await clear();
    const c = await freshCommunity(t.a, t.b, `E2E pins ${tag}`);
    const other = await freshCommunity(t.a, t.b, `E2E elsewhere ${tag}`);
    try {
      await A.goto(APP + t.channelUrl(c));
      await settled(A);
      const pinned = A.getByRole("region", { name: "Pinned" });
      t.expect((await pinned.count()) === 0, "nothing pinned, no list");

      const side = A.locator('[data-region="side"]');
      await side.getByRole("link", { name: /general/ }).hover();
      await side
        .getByRole("button", { name: /general/ })
        .first()
        .click();
      const pin = A.getByRole("button", {
        name: "Pin to the top of the sidebar",
      });
      await pin.waitFor();
      await A.screenshot({ path: `${t.results}/sidebar-pins-menu.png` });
      await pin.click();
      const channel = pinned.getByRole("link", {
        name: new RegExp(`general in E2E pins ${tag}`),
      });
      await channel.waitFor();

      // A person, from Home's list.
      await A.goto(APP);
      await A.locator(`[data-region="side"] a[href="/messages/${t.dm}"]`).click(
        { button: "right" },
      );
      await pin.click();
      const person = pinned.locator(`a[href="/messages/${t.dm}"]`);
      await person.waitFor();

      // From another community: a new message counts, and one click opens it.
      await A.goto(APP + t.channelUrl(other));
      await settled(A);
      await B.goto(APP + t.channelUrl(c));
      await say(B, `psst ${tag}`);
      await t.until(
        async () => /1 unread/.test(await channel.textContent()),
        "a new message shows on the pinned channel",
      );
      for (const theme of ["light", "dark"]) {
        await setLook(A, theme, "violet");
        const flaws = await axeViolations(A);
        t.expect(flaws.length === 0, `axe ${theme}: ${flaws.join("\n")}`);
        await A.screenshot({ path: `${t.results}/sidebar-pins-${theme}.png` });
      }
      await channel.click();
      await A.getByText(`psst ${tag}`).waitFor();
      await t.until(
        async () => !/unread/.test(await channel.textContent()),
        "read, the count goes",
      );

      const order = () =>
        pinned
          .getByRole("link")
          .evaluateAll((links) => links.map((l) => l.getAttribute("href")));
      const [first, second] = [t.channelUrl(c), `/messages/${t.dm}`];
      t.expect((await order()).join() === [first, second].join(), "as pinned");
      await person.focus();
      await A.keyboard.press("Shift+ArrowUp");
      await t.until(
        async () => (await order()).join() === [second, first].join(),
        "Shift and an arrow move it",
      );
      t.expect(
        await person.evaluate((el) => el === document.activeElement),
        "the moved row keeps the focus",
      );
      // Saved before it goes back: else the order asked for below could still be
      // the one from the start, and the reload would cut the saving off.
      const saved = async () =>
        (await call("/api/sidebar-pins", { cookie: t.a.cookie })).pins[0].type;
      await t.until(
        async () => (await saved()) !== "channel",
        "the server has the first move",
      );
      await person.dragTo(channel);
      await t.until(
        async () => (await order()).join() === [first, second].join(),
        "dragging moves it back",
      );
      // On screen at once; kept once the server has it.
      await t.until(
        async () => (await saved()) === "channel",
        "the server has the order",
      );
      await A.reload();
      await channel.waitFor();
      // The conversation's name comes a moment after the channel's.
      await t.until(
        async () => (await order()).join() === [first, second].join(),
        "the order is kept",
      );

      await channel.hover();
      await pinned
        .getByRole("button", {
          name: "Take general off the top of the sidebar",
        })
        .click();
      await channel.waitFor({ state: "detached" });
      t.expect((await person.count()) === 1, "the other one stays");
    } finally {
      await clear();
    }
  },
};
