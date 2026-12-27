// SPDX-License-Identifier: AGPL-3.0-only
// Accessibility checks (ADR 0059): axe-core runs inside the page and reports
// what breaks WCAG 2.2 level A and AA rules: missing names, contrast, roles,
// keyboard traps it can see. Development only; nothing of it ships.
import { settled } from "./ui.mjs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * The rule breaks on the page now (or inside `within`, a CSS selector), as
 * short lines: "rule: target (summary)". Empty when everything passes.
 */
export async function axeViolations(page, within) {
  if (!(await page.evaluate(() => "axe" in window)))
    // Not a script tag: the app's CSP refuses inline ones.
    await page.evaluate(AXE);
  const results = await page.evaluate(
    async ({ tags, within }) => {
      const r = await window.axe.run(within ?? document, {
        runOnly: { type: "tag", values: tags },
        resultTypes: ["violations"],
      });
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => ({
          target: n.target.join(" "),
          summary: n.failureSummary,
        })),
      }));
    },
    { tags: WCAG, within },
  );
  return results.flatMap((v) =>
    v.nodes.map(
      (n) =>
        `${v.id} [${v.impact}]: ${n.target}\n      ${(n.summary ?? "").replace(/\n/g, " | ")}`,
    ),
  );
}

/** Sets the colour scheme the way the app does (data-theme, data-tone on <html>). */
export async function setLook(page, theme, tone) {
  await page.evaluate(
    ({ theme, tone }) => {
      const html = document.documentElement;
      html.dataset.theme = theme;
      if (tone === "violet") delete html.dataset.tone;
      else html.dataset.tone = tone;
    },
    { theme, tone },
  );
  // Let transitions settle before colours are measured.
  await settled(page);
}
