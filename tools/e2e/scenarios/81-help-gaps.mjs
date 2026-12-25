// SPDX-License-Identifier: AGPL-3.0-only
// Polish (ADR 0142): the help dialog keeps one size while the user types,
// found or not; rows stacked in the channel list, Home's list and the
// members column keep a small gap, so none touch.
import { APP, call } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";

// The gaps between rows set one under another, in order.
const gaps = (page, selector) =>
  page.evaluate((selector) => {
    const rows = [...document.querySelectorAll(selector)].filter(
      (e) => e.getBoundingClientRect().height > 0,
    );
    const found = [];
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1].getBoundingClientRect();
      const b = rows[i].getBoundingClientRect();
      if (Math.abs(a.left - b.left) > 2 || b.top < a.bottom - 1) continue;
      found.push(Math.round(b.top - a.bottom));
    }
    return found;
  }, selector);

const apart = (t, where, found) =>
  t.expect(
    found.length > 0 && found.every((gap) => gap >= 4),
    `rows in ${where} stand apart (${found.join(", ")})`,
  );

export default {
  name: "help gaps",
  async run(t) {
    const { A } = t;
    await A.setViewportSize({ width: 1280, height: 860 });
    const { community } = await call("/api/communities", {
      method: "POST",
      cookie: t.a.cookie,
      body: { name: `E2E gaps ${Date.now() % 100000}`, template: "gaming" },
    });

    try {
      for (const theme of ["light", "dark"]) {
        // The gaming template: three text channels, three voice ones.
        await A.goto(APP + `/c/${community.id}`);
        await setLook(A, theme);
        await A.locator(".voice-entry").nth(2).waitFor();
        apart(
          t,
          `the channel list (${theme})`,
          await gaps(A, ".side-list .plain-list > li > .side-item, .voice-entry > button"),
        );

        await A.goto(APP + t.channelUrl());
        await setLook(A, theme);
        await A.locator(".members .member").nth(1).waitFor();
        apart(t, `the members column (${theme})`, await gaps(A, ".members .member"));

        await A.goto(APP + "/");
        await setLook(A, theme);
        await A.locator(".side-list > .side-item").nth(2).waitFor();
        apart(t, `Home's list (${theme})`, await gaps(A, ".side-list > .side-item"));
      }

      // Help: one height for all features, a few and none.
      await A.keyboard.press("F1");
      const dialog = A.locator(".help-dialog");
      await dialog.waitFor();
      const height = async () => Math.round((await dialog.boundingBox()).height);
      const all = await height();
      await A.keyboard.type("voice");
      const some = await height();
      await A.keyboard.type("zzzq");
      await A.locator(".help-none").waitFor();
      const none = await height();
      t.expect(
        all === some && some === none,
        `help keeps its size (${all}, ${some}, ${none})`,
      );
      await A.keyboard.press("Escape");
    } finally {
      await call(`/api/communities/${community.id}`, {
        method: "DELETE",
        cookie: t.a.cookie,
      }).catch(() => {});
    }
  },
};
