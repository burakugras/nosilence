// SPDX-License-Identifier: AGPL-3.0-only
// Tints and edges (ADR 0165): a word on a tint of its own colour reads in every
// look, the message box grows with its lines, and what stands under each other
// ends in line.
import { APP } from "../lib/api.mjs";
import { settled } from "../lib/ui.mjs";

const box = (locator) =>
  locator.evaluate((e) => {
    const { left, right, height } = e.getBoundingClientRect();
    return { left, right, height };
  });

/** Every rule with a colour on a tint of it, below 4.5:1 in some look. */
const faint = () => {
  const COLOUR = /var\(--(ink-)?(accent|danger|success|warning)/;
  const TINT = /(accent|danger|success|warning)\) \d+%|accent-soft/;
  const rules = [];
  const collect = (list) => {
    for (const r of list) {
      const paint = r.style?.background || r.style?.backgroundColor || "";
      if (COLOUR.test(r.style?.color) && TINT.test(paint))
        rules.push([r.selectorText, r.style.color, paint]);
      if (r.cssRules?.length) collect(r.cssRules);
    }
  };
  for (const sheet of document.styleSheets) collect(sheet.cssRules);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const light = (...layers) => {
    for (const c of layers) {
      pen.fillStyle = c;
      pen.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((v) =>
      v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const html = document.documentElement;
  const before = { ...html.dataset };
  const under = document.body.appendChild(document.createElement("div"));
  const word = under.appendChild(document.createElement("i"));
  under.style.transition = word.style.transition = "none";
  const found = new Set();
  for (const theme of ["light", "dark"])
    for (const tone of ["", "ocean", "matcha", "peach", "graphite"]) {
      html.dataset.theme = theme;
      if (tone) html.dataset.tone = tone;
      else delete html.dataset.tone;
      for (const [selector, color, paint] of rules)
        for (const base of ["--bg-main", "--bg-side", "--bg-raised"]) {
          under.style.background = `var(${base})`;
          word.style.color = color;
          word.style.background = paint;
          const page = getComputedStyle(under).backgroundColor;
          const { color: ink, backgroundColor: tint } = getComputedStyle(word);
          const [a, b] = [light(page, tint), light(page, ink)];
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 4.5)
            found.add(`${selector} ${ratio.toFixed(2)} (${theme} ${tone})`);
        }
    }
  under.remove();
  html.dataset.theme = before.theme;
  if (before.tone) html.dataset.tone = before.tone;
  else delete html.dataset.tone;
  return { measured: rules.length, found: [...found] };
};

export default {
  name: "tints and edges",
  async run(t) {
    const { A } = t;
    const size = A.viewportSize();
    await A.setViewportSize({ width: 1440, height: 900 });
    await A.goto(APP + t.channelUrl());
    await settled(A);

    const { measured, found } = await A.evaluate(faint);
    t.expect(measured >= 30, `the rules were found: ${measured}`);
    t.expect(found.length === 0, `readable on its tint: ${found.join("; ")}`);

    // The message box, by its lines, up to its limit, and back.
    const text = A.getByRole("textbox", { name: /^Message / });
    const height = async () => (await box(text)).height;
    const one = await height();
    await text.fill("one\ntwo\nthree");
    const three = await height();
    t.expect(three > one + 30, `three lines in sight: ${one}, ${three}`);
    await text.fill("line\n".repeat(30));
    t.expect((await height()) <= 160, `then it scrolls: ${await height()}`);
    await text.fill("");
    t.expect((await height()) === one, "one line again");

    // The lobby: the list ends where the room's card ends.
    await A.goto(`${APP}/c/${t.community.id}`);
    await A.locator(".lobby-list li").first().waitFor();
    await settled(A);
    const card = await box(A.locator(".lobby-live").first());
    const row = await box(A.locator(".lobby-list li").first());
    t.expect(
      Math.abs(card.right - row.right) <= 1 &&
        Math.abs(card.left - row.left) <= 1,
      `the lobby's edges: ${JSON.stringify({ card, row })}`,
    );

    // "Copy" is beside the friends' pictures, not on them, in every language.
    await A.goto(`${APP}/friends`);
    await A.locator(".friends-share-faces .avatar").first().waitFor();
    await settled(A);
    const spare = await A.locator(".friends-share").evaluate((card) => {
      const button = card.querySelector("button");
      const row = card.querySelector(".friends-share-faces");
      const said = button.textContent;
      const words = [
        "Copy",
        "Kopieren",
        "Копировать",
        "Скопировано",
        "Kopyalandı",
      ];
      const found = words.map((word) => {
        button.firstChild.data = word;
        const { top, bottom } = row.getBoundingClientRect();
        const shown = [...row.children]
          .map((e) => e.getBoundingClientRect())
          .filter((b) => b.top < bottom - 1);
        return {
          word,
          shown: shown.length,
          whole: shown.every((b) => b.top >= top - 1 && b.bottom <= bottom + 1),
          gap:
            button.getBoundingClientRect().left -
            Math.max(...shown.map((b) => b.right)),
        };
      });
      button.firstChild.data = said;
      return found;
    });
    t.log(`beside the pictures: ${JSON.stringify(spare)}`);
    t.expect(
      spare.every(({ shown, whole, gap }) => shown > 0 && whole && gap >= 4),
      `the pictures end before the button: ${JSON.stringify(spare)}`,
    );
    await A.setViewportSize(size);
  },
};
