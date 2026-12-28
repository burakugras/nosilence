// SPDX-License-Identifier: AGPL-3.0-only
// The app in German and Russian (ADR 0180): on a laptop's screen no word of
// the lobby, the settings' sections, the status menu or the event form is cut
// or pushed out of its place, and a room keeps its translated name.
import { APP, freshCommunity } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

const speak = (page, language) =>
  page.evaluate(async (language) => {
    const { setLanguage } = await import("/e2e/i18n.js");
    await setLanguage(language);
  }, language);

// Texts of these elements that run past their own box or take two lines.
const unfit = (locator) =>
  locator.evaluateAll((all) =>
    all
      .filter((e) => {
        // The text only: an icon beside it is no second line.
        const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        const tops = [];
        while (walker.nextNode()) {
          const words = document.createRange();
          words.selectNodeContents(walker.currentNode);
          for (const r of words.getClientRects())
            if (r.width > 0) tops.push(r.top);
        }
        const twoLines = Math.max(...tops) - Math.min(...tops) > 8;
        return e.scrollWidth > e.clientWidth + 1 || twoLines;
      })
      .map((e) => e.textContent),
  );

export default {
  name: "german russian",
  async run(t) {
    const { A } = t;
    const c = await freshCommunity(t.a, t.b, "Sprachen");
    await A.setViewportSize({ width: 1366, height: 641 });
    const inBoth = async (what, check) => {
      for (const language of ["de", "ru"]) {
        await speak(A, language);
        await settled(A);
        await check(language, `${what} in ${language}`);
      }
      await speak(A, "en");
    };

    await A.goto(`${APP}/c/${c.id}`);
    const room = A.locator(".lobby-room").first();
    await room.waitFor();
    await inBoth("an empty room's name and its button", async (_, what) => {
      const cut = await unfit(room.locator(".lobby-room-words > a"));
      t.expect(cut.length === 0, `${what}: ${cut}`);
      const words = await room.locator(".lobby-room-words").boundingBox();
      const button = await room.locator("button").boundingBox();
      const text = await room.locator(".lobby-room-words p").evaluate((e) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return r.getBoundingClientRect().right;
      });
      t.expect(
        text <= button.x && words.width > 60,
        `${what}: the words end before it (${text} / ${button.x})`,
      );
    });

    // An event's times: the three fields stay on one line.
    await A.getByRole("button", { name: /^Events/ })
      .first()
      .click();
    await A.getByRole("button", { name: "New event" }).first().click();
    const times = A.locator(".event-times").first();
    await times.waitFor();
    await inBoth("the times", async (_, what) => {
      const bottoms = await times
        .locator('input[type="date"], input[type="time"]')
        .evaluateAll((all) =>
          all.map((e) => Math.round(e.getBoundingClientRect().bottom)),
        );
      t.expect(new Set(bottoms).size === 1, `${what} line up: ${bottoms}`);
    });
    await A.keyboard.press("Escape");
    await A.keyboard.press("Escape");
    await A.getByRole("dialog").waitFor({ state: "detached" });

    await A.getByRole("button", { name: "Settings", exact: true }).click();
    const nav = A.getByRole("dialog").locator("nav button");
    await nav.first().waitFor();
    await inBoth("the sections' names", async (_, what) => {
      const cut = await unfit(nav);
      t.expect(cut.length === 0, `${what} take one line: ${cut}`);
    });
    await A.keyboard.press("Escape");

    // In a room: its name in the column's tab and in the message box.
    await joinVoice(t, A, c);
    await A.getByRole("button", { name: /^Voice connected:/ }).click();
    const names = {
      de: ["Allgemein", "Nachricht in den Chat von Allgemein"],
      ru: ["Общий", "Сообщение в чат «Общий»"],
    };
    await inBoth("the room", async (language, what) => {
      const [name, message] = names[language];
      const tab = await A.locator(".column-tab-name").textContent();
      t.expect(tab === name, `${what}, in the column's tab: ${tab}`);
      await A.getByRole("textbox", { name: message }).waitFor();
    });
  },
};
