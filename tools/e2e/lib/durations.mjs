// SPDX-License-Identifier: AGPL-3.0-only
// How long each scenario took last time (durations.json, ignored by Git): the
// longest start first, so that no worker is left alone with one at the end.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../durations.json", import.meta.url));

function read() {
  try {
    return existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  } catch {
    // Cut short while writing: only the order is lost.
    return {};
  }
}

/** Longest first; ones never timed go before all others. */
export function longestFirst(names) {
  const ms = read();
  return [...names].sort((x, y) => (ms[y] ?? Infinity) - (ms[x] ?? Infinity) || 0);
}

export function remember(outcome) {
  const ms = read();
  for (const o of outcome) if (o.ok) ms[o.name] = o.ms;
  writeFileSync(FILE, JSON.stringify(ms, null, 2));
}
