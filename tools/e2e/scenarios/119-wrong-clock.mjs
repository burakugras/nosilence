// SPDX-License-Identifier: AGPL-3.0-only
// A computer whose clock is two hours off, either way (ADR 0193): a reminder in
// an hour is in an hour, muting for an hour works, and someone timed out sees it.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { messageAction, say } from "../lib/ui.mjs";

const HOUR = 3_600_000;

export default {
  name: "wrong clock",
  async run(t) {
    const { A, a } = t;
    const errors = [];
    const club = await freshCommunity(a, t.b, "Clock");
    await A.goto(APP + t.channelUrl(club));
    const id = await say(A, "tick");
    const timeout = `/api/communities/${club.id}/members/${t.b.user.id}/timeout`;

    for (const hours of [2, -2]) {
      const b = { ...t.b };
      const page = await signedInPage(A.context().browser(), b, errors, (ctx) =>
        ctx.addInitScript((off) => {
          const Real = Date;
          window.Date = class extends Real {
            constructor(...given) {
              super(...(given.length ? given : [Real.now() + off]));
            }
            static now() {
              return Real.now() + off;
            }
          };
        }, hours * HOUR),
      );
      await page.goto(APP + t.channelUrl(club));
      const row = page.locator(`[data-message-id="${id}"]`);
      await row.waitFor();
      const what = `with a clock ${hours} hours off`;
      const inAnHour = (at) =>
        Math.abs(Date.parse(at) - Date.now() - HOUR) < 90_000;

      await messageAction(row, "Remind me");
      await page
        .getByRole("dialog", { name: "Remind me" })
        .getByRole("button", { name: /^In 1 hour/ })
        .click();
      const reminder = await t.until(
        async () =>
          (await call("/api/reminders", { cookie: b.cookie })).reminders.find(
            (r) => r.id === id,
          ),
        `a reminder is set ${what}`,
      );
      t.expect(inAnHour(reminder.at), `in an hour, ${what} (${reminder.at})`);
      await call("/api/reminders", {
        method: "DELETE",
        cookie: b.cookie,
        body: { kind: "channel", id },
      });

      await page
        .getByRole("button", { name: /^Notifications for/ })
        .first()
        .click();
      const menu = page.getByRole("dialog", { name: /^Notifications for/ });
      await menu.getByText("Nothing", { exact: true }).click();
      await menu.getByText("1 hour", { exact: true }).click();
      await menu.getByRole("button", { name: "Save" }).click();
      const muted = await t.until(
        async () =>
          (
            await call("/api/notification-settings", { cookie: b.cookie })
          ).settings.find((s) => [club.id, club.text.id].includes(s.id)),
        `muting works ${what}`,
      );
      t.expect(inAnHour(muted.until), `for an hour, ${what} (${muted.until})`);

      await call(timeout, {
        method: "PUT",
        cookie: a.cookie,
        body: { seconds: 300 },
      });
      await page
        .getByText(/^You are timed out until/)
        .waitFor({ timeout: 10_000 });
      await call(timeout, {
        method: "PUT",
        cookie: a.cookie,
        body: { seconds: 0 },
      });
      await page
        .getByRole("textbox", { name: /^Message / })
        .waitFor({ timeout: 10_000 });
      await call(`/api/notification-settings/${muted.type}/${muted.id}`, {
        method: "DELETE",
        cookie: b.cookie,
      });
      await page.context().close();
    }
    t.expect(errors.length === 0, `no page errors (${errors.join(" | ")})`);
  },
};
