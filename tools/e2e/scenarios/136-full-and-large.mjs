// SPDX-License-Identifier: AGPL-3.0-only
// Long names, full lists and large text in the longer languages: names keep
// their room, nothing lies over its neighbour or past its box, and no English
// is left in the other languages (ADR 0211).
import { APP, account, befriend, call, freshCommunity } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { settled } from "../lib/ui.mjs";

const LONG = "Maximilian von Hohenstauffenberg";
const NAME = "Weekend trip planning committee, the summer";
const people = [
  ["Mert", "mert_1", "member"],
  [LONG, "maximilianvonhohenstauffenberg_1", "moderator"],
  ["Priya Raghunathan", "priya_r", "member"],
].map(([display_name, username, role], i) => ({
  user_id: `00000000-0000-4000-8000-00000000000${i + 1}`,
  display_name,
  username,
  role,
  avatar: null,
  timed_out_until:
    i === 2 ? new Date(Date.now() + 20 * 3600e3).toISOString() : null,
}));

const EVENT = {
  id: "00000000-0000-4000-8000-000000000009",
  title: "Board games",
  description: null,
  channel_id: null,
  location: "Online",
  starts_at: new Date(Date.now() + 30 * 3600e3).toISOString(),
  ends_at: null,
  end_at: new Date(Date.now() + 33 * 3600e3).toISOString(),
  status: "scheduled",
  creator: null,
  interested: [],
  repeat: "weekly",
  time_zone: "Europe/Istanbul",
};

/** Adds to the list a GET brings, in the page only. */
const adding = (page, url, add) =>
  page.route(url, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const json = await response.json();
    add(json);
    return route.fulfill({ response, json });
  });

const box = (l) => l.evaluate((e) => e.getBoundingClientRect().toJSON());
const cut = (l) => l.evaluate((e) => e.scrollWidth - e.clientWidth);

export default {
  name: "full lists and large text",
  async run(t) {
    const P = t.A;
    await P.setViewportSize({ width: 1100, height: 720 });
    const c = await freshCommunity(t.a, t.b, "Long names");
    await adding(P, /\/api\/communities\/[^/]+\/members$/, (j) =>
      j.members.push(...people),
    );
    await adding(P, /\/api\/communities\/[^/]+\/events$/, (j) =>
      j.events.push(EVENT),
    );
    await adding(P, /\/moderation-log$|\/log$/, (j) =>
      j.entries.unshift({
        id: EVENT.id,
        action: "slow_mode",
        actor: "Mert",
        target: { id: null, display_name: null, username: null },
        reason: null,
        details: { channel: "general", seconds: 300 },
        at: new Date().toISOString(),
      }),
    );

    // A group with a long name: the header keeps its search and its tools.
    const other = await account("c");
    await signedInPage(P.context().browser(), other, []);
    await befriend(t.a, other);
    const { conversation: group } = await call("/api/conversations", {
      method: "POST",
      cookie: t.a.cookie,
      body: {
        member_ids: [t.b.user.id, other.user.id],
        name: NAME,
      },
    });

    const look = async (language, text) => {
      await P.evaluate(
        async ({ language, text }) => {
          const { setLanguage } = await import("/e2e/i18n.js");
          await setLanguage(language);
          document.documentElement.dataset.text = text;
        },
        { language, text },
      );
      await settled(P);
    };
    const settingsPage = async (n) => {
      await P.getByRole("dialog").locator("nav button").nth(n).click();
      await settled(P);
    };

    await P.goto(`${APP}/messages/${group.id}`);
    await P.locator(".main-header .search-box").waitFor();
    for (const text of ["normal", "larger"]) {
      await look("en", text);
      const past = await P.locator(".main-header").evaluate((e) => {
        const edge = e.getBoundingClientRect().right;
        return [...e.querySelectorAll("button, input")].filter(
          (x) => x.getBoundingClientRect().right > edge,
        ).length;
      });
      t.expect(
        past === 0,
        `${text}: ${past} of the header's tools are out of the page`,
      );
    }
    const shown = await P.locator(".main-header .header-name").getAttribute(
      "title",
    );
    t.expect(shown === NAME, `a group's cut name has the title "${shown}"`);

    // The lobby's room and the members beside it.
    await P.goto(`${APP}/c/${c.id}`);
    await P.locator("aside.members button.member").nth(4).waitFor();
    await look("ru", "larger");
    const seats = P.locator(".lobby-room-words > p").first();
    const lines = await seats.evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return range.getClientRects().length;
    });
    t.expect(lines === 1, `the free seats take ${lines} lines`);
    const long = P.locator("aside.members button.member", { hasText: LONG });
    const name = long.locator(".name");
    const room = (await box(name)).width;
    t.expect(room > 120, `a moderator's name has ${room} px`);
    t.expect(
      (await name.getAttribute("title")) === LONG,
      "a cut name has no title",
    );
    t.expect(
      (await long.locator(".member-role").getAttribute("title")) ===
        "Модератор" && (await long.locator(".member-role svg").count()) === 1,
      "a moderator has no mark",
    );

    // The person's card holds all of its words.
    await long.click();
    const card = P.locator(".person-card");
    await card.waitFor();
    await settled(P);
    const over = await card.evaluate((e) => {
      const edge = e.getBoundingClientRect().right;
      return [...e.querySelectorAll(".person-card-names *")]
        .filter((x) => x.getBoundingClientRect().right > edge)
        .map((x) => x.textContent);
    });
    t.expect(over.length === 0, `past the card's edge: ${over.join(" | ")}`);
    await P.keyboard.press("Escape");

    // Deleting an event stays on the first row; a time is not cut.
    await P.locator(".events-row").click();
    const manage = P.locator(".event-manage").first();
    await manage.waitFor();
    for (const [language, text] of [
      ["tr", "normal"],
      ["de", "large"],
      ["ru", "larger"],
    ]) {
      await look(language, text);
      const first = await box(manage.locator(".event-manage-main"));
      const last = await box(manage.locator(".event-delete"));
      t.expect(
        Math.abs(first.top - last.top) < 3,
        `${language}: deleting an event is alone on its row`,
      );
    }
    await P.locator(".events-new").click();
    const start = P.locator(".event-times input[type=time]").first();
    await start.waitFor();
    await settled(P);
    const wide = (await box(start)).width;
    t.expect(wide > 150, `the start has ${wide} px at the largest text`);

    // The members in the community's settings.
    await P.goto(APP + t.channelUrl(c));
    await P.locator(".community-header .community-name").click();
    await P.getByRole("button", { name: "Community settings" }).click();
    const dialog = P.getByRole("dialog");
    await dialog
      .locator("nav")
      .getByRole("button", { name: "Members and roles", exact: true })
      .click();
    const row = (who) => dialog.locator("li.member-row", { hasText: who });
    await row("Mert").waitFor();
    for (const [language, text] of [
      ["ru", "larger"],
      ["de", "large"],
      ["tr", "larger"],
    ]) {
      await look(language, text);
      for (const who of ["Mert", LONG])
        t.expect(
          (await cut(row(who).locator("strong"))) <= 0,
          `${language}: ${who} is cut in the list of members`,
        );
      const until = await box(row("Priya").locator(".timed-out-until"));
      const tag = await box(row("Priya").locator(".role-tag"));
      t.expect(
        until.right <= tag.left,
        `${language}: the timeout lies over the role`,
      );
    }

    // How long slow mode waits, in the reader's language.
    await look("en", "normal");
    await dialog
      .locator("nav")
      .getByRole("button", { name: "Moderation log", exact: true })
      .click();
    await dialog.getByText(/5 minutes/).waitFor();
    await look("tr", "normal");
    await dialog.getByText(/5 dakika/).waitFor();
    await look("ru", "normal");
    await dialog.getByText(/5 минут/).waitFor();
    await look("de", "normal");
    await dialog.getByText(/5 Minuten/).waitFor();
    await look("en", "normal");

    // Deleting an account: the three choices beside each other, not over.
    await P.goto(APP + t.channelUrl(c));
    await P.locator(".user-panel > button").last().click();
    await dialog.locator("nav button").first().waitFor();
    await settingsPage((await dialog.locator("nav button").count()) - 1);
    const picks = dialog.locator(".hand-over-picks").first();
    await picks.waitFor();
    for (const [language, text] of [
      ["en", "normal"],
      ["tr", "normal"],
      ["ru", "larger"],
    ]) {
      await look(language, text);
      const bad = await picks.evaluate((e) => {
        const r = [...e.querySelectorAll("select")].map((x) =>
          x.getBoundingClientRect(),
        );
        const edge = e.getBoundingClientRect().right + 1;
        return r.some(
          (a, i) =>
            a.right > edge ||
            r.some(
              (b, j) =>
                j > i && Math.abs(a.top - b.top) < 5 && a.right > b.left,
            ),
        );
      });
      t.expect(
        !bad,
        `${language}: the choices lie over each other or past their card`,
      );
      const sideways = await cut(dialog.locator("section").first());
      t.expect(
        sideways <= 0,
        `${language}: the page scrolls ${sideways} px sideways`,
      );
    }
  },
};
