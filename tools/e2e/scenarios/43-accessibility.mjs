// SPDX-License-Identifier: AGPL-3.0-only
// Accessibility (ADR 0059): axe-core checks the main screens against WCAG 2.2
// A and AA (names, roles, contrast, structure). The screens where colour does
// most of the work are checked in every look: light and dark, each of the
// four colours. Signed-out pages are checked in a fresh browser. Any rule
// broken anywhere fails the scenario with the full list.
import { writeFileSync } from "node:fs";
import { APP } from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { say, settled } from "../lib/ui.mjs";

const LOOKS = ["dark", "light"].flatMap((theme) =>
  ["violet", "ocean", "matcha", "peach", "graphite"].map((tone) => ({
    theme,
    tone,
  })),
);

export default {
  name: "accessibility",
  async run(t) {
    const { A, B } = t;
    // Without motion, so a fade-in is never checked halfway (the pinned
    // message bar fades in over 0.25 s and was sometimes caught faint).
    await A.emulateMedia({ reducedMotion: "reduce" });
    const found = [];
    const check = async (where, page = A, within) => {
      for (const line of await axeViolations(page, within))
        found.push(`${where}: ${line}`);
    };
    const everyLook = async (where, page = A) => {
      for (const look of LOOKS) {
        await setLook(page, look.theme, look.tone);
        await check(`${where} (${look.theme} ${look.tone})`, page);
      }
      await setLook(page, "dark", "violet");
    };
    const settle = () => settled(A);

    // Something unread in a conversation and a channel: their rows show a count.
    await A.goto(`${APP}/friends`);
    await B.goto(`${APP}/messages/${t.dm}`);
    await say(B, `unread here ${Date.now() % 10000}`);
    await B.goto(`${APP}${t.channelUrl()}`);
    await say(B, `unread there ${Date.now() % 10000}`);
    await A.goto(`${APP}/c/${t.community.id}`);
    await A.locator(".side-item.unread").first().waitFor();
    await settle();
    await check("lobby with something unread");

    // Catch up, in every look.
    await A.goto(`${APP}/`);
    await A.getByRole("heading", { name: "Catch up" }).waitFor();
    await A.locator(".side-item.unread").first().waitFor();
    await settle();
    await everyLook("catch up");

    // Friends, with the form open, in every look.
    await A.goto(`${APP}/friends`);
    await A.getByRole("button", { name: "Add a friend" }).click();
    await settle();
    await everyLook("friends");

    // A text channel with messages, in every look.
    await A.goto(`${APP}${t.channelUrl()}`);
    // A mention too: its row is tinted, and its time must still be readable.
    await B.goto(`${APP}${t.channelUrl()}`);
    await say(B, `@${t.a.user.username} hello`);
    await A.locator(".messages li.mentions-me").last().waitFor();
    await say(A, `Accessibility check ${Date.now() % 10000}`);
    await settle();
    await everyLook("text channel");

    // Panels over the channel, each from a fresh page.
    const channel = async () => {
      await A.goto(`${APP}${t.channelUrl()}`);
      await A.getByRole("list", { name: "Messages" }).waitFor();
    };
    await channel();
    const search = A.getByRole("searchbox", {
      name: `Search ${t.community.name}`,
    });
    await search.fill("check");
    await search.press("Enter");
    await A.getByRole("complementary", { name: "Search results" }).waitFor();
    await settle();
    await check("search results");
    await channel();
    await A.getByRole("button", { name: /^Inbox/ }).click();
    await A.getByRole("complementary", { name: "Inbox" }).waitFor();
    await settle();
    await check("inbox");
    await channel();
    await A.getByRole("button", {
      name: "Saved messages",
      exact: true,
    }).click();
    await A.getByRole("complementary", { name: "Saved messages" }).waitFor();
    await settle();
    await check("saved messages");
    await channel();
    const pins = A.getByRole("button", {
      name: "Pinned messages",
      exact: true,
    });
    if (await pins.count()) {
      await pins.click();
      await A.getByRole("dialog", { name: "Pinned messages" }).waitFor();
      await settle();
      await check("pinned messages");
      await channel();
    }
    await A.getByRole("complementary", { name: "Members" })
      .getByRole("button", { name: /^E2E B\b/ })
      .click();
    await A.getByRole("dialog", { name: "E2E B" }).waitFor();
    await settle();
    await check("member card");
    await A.goto(`${APP}/`);
    await A.getByRole("button", { name: "Upcoming events" }).click();
    await A.getByRole("dialog", { name: "Upcoming events" }).waitFor();
    await settle();
    await check("upcoming events");

    // The community lobby, friends, a direct conversation.
    await A.goto(`${APP}/c/${t.community.id}`);
    await settle();
    await check("lobby");
    await A.goto(`${APP}/friends`);
    await settle();
    await check("friends");
    await A.goto(`${APP}/messages/${t.dm}`);
    await settle();
    await check("direct conversation");

    // Windows over the app: quick switcher, create or join.
    await A.goto(`${APP}${t.channelUrl()}`);
    // The shortcut works once the app is up: its composer shows.
    await A.locator("form.composer, .composer-area").first().waitFor();
    await settle();
    await A.keyboard.press("Control+k");
    await A.getByRole("dialog").first().waitFor();
    await settle();
    await check("quick switcher");
    await A.keyboard.press("Escape");
    await A.getByRole("navigation", { name: "Communities" })
      .getByRole("button", { name: "Create or join a community" })
      .click();
    await A.getByRole("dialog", {
      name: "Create or join a community",
    }).waitFor();
    await settle();
    await check("create or join");
    await A.keyboard.press("Escape");

    // Every section of the user's settings, in every look for the first.
    await A.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = A.getByRole("dialog", { name: "Settings" });
    await settings.waitFor();
    const sections = await settings
      .getByRole("navigation")
      .getByRole("button")
      .allTextContents()
      .catch(() => []);
    const names = sections.length
      ? sections
      : await settings.locator(".settings-nav button").allTextContents();
    for (const [i, name] of names.entries()) {
      await settings.getByRole("button", { name, exact: true }).click();
      await settle();
      if (i === 0) await everyLook(`settings ${name}`);
      else await check(`settings ${name}`);
    }
    await A.keyboard.press("Escape");

    // Community settings.
    await A.goto(`${APP}/c/${t.community.id}`);
    await A.locator(".community-header .community-name").click();
    const menu = A.getByRole("dialog", { name: `${t.community.name} menu` });
    await menu.waitFor();
    await settle();
    await check("community menu");
    await menu.getByRole("button", { name: "Community settings" }).click();
    const cs = A.getByRole("dialog", { name: t.community.name, exact: true });
    await cs.waitFor();
    const csNames = await cs.locator("nav button").allTextContents();
    for (const name of csNames) {
      await cs.getByRole("button", { name, exact: true }).first().click();
      await settle();
      await check(`community settings ${name}`);
    }
    await A.keyboard.press("Escape");

    // Signed out: sign-in, sign-up, forgotten password.
    const ctx = await A.context()
      .browser()
      .newContext({
        locale: "en-US",
        viewport: { width: 1280, height: 900 },
        reducedMotion: "reduce",
      });
    const out = await ctx.newPage();
    for (const path of ["/login", "/register", "/forgot-password"]) {
      await out.goto(`${APP}${path}`);
      await out.getByRole("heading").first().waitFor();
      await settled(out);
      if (path === "/login") await everyLook("sign in", out);
      else await check(path, out);
    }
    await ctx.close();

    // The full list, for fixing.
    if (found.length)
      writeFileSync(
        `${t.results}/accessibility.txt`,
        [...new Set(found)].join("\n"),
      );
    if (found.length)
      throw new Error(
        `${found.length} accessibility problems:\n  ${[...new Set(found)].join("\n  ")}`,
      );
  },
};
