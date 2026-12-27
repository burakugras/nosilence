// SPDX-License-Identifier: AGPL-3.0-only
// Runs the end-to-end scenarios against the running development stack. Each
// run makes fresh communities (owned by A, with B in them), so scenarios never
// depend on what an earlier run left behind; the accounts are reused.
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  api,
  account,
  directConversation,
  freshCommunity,
  madeCommunities,
  shard,
  sweep,
} from "./lib/api.mjs";
import { launch, signedInPage } from "./lib/browser.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = value("--only")?.split(",");

const here = fileURLToPath(new URL(".", import.meta.url));
const results = join(here, "results", shard ? `shard-${shard[1]}` : "");
rmSync(results, { recursive: true, force: true });
mkdirSync(results, { recursive: true });

const files = readdirSync(join(here, "scenarios"))
  .filter((f) => f.endsWith(".mjs"))
  .sort();
const scenarios = [];
for (const f of files) {
  const s = (await import(`./scenarios/${f}`)).default;
  if (!only || only.some((o) => s.name.includes(o))) scenarios.push(s);
}
if (shard) {
  const [, i, n] = shard.map(Number);
  const mine = scenarios.filter((_, at) => at % n === i - 1);
  scenarios.splice(0, scenarios.length, ...mine);
}
if (scenarios.length === 0) {
  console.error(`No scenario matches ${only}. Scenarios: ${files.join(", ")}`);
  process.exit(2);
}

const up = await api("/api/auth/providers").catch(() => null);
if (!up || up.status !== 200) {
  console.error(
    "The development stack is not answering at the app address. See README.md.",
  );
  process.exit(2);
}

const stamp = new Date().toISOString().slice(11, 19);
const a = await account("a");
const b = await account("b");
const browser = await launch({ headful: flag("--headful") });
const errors = [];
const A = await signedInPage(browser, a, errors);
const B = await signedInPage(browser, b, errors);

// What earlier runs left behind goes first (ADR 0147).
for (const who of [a, b]) {
  const was = await sweep(who);
  if (was.communities > 0 || was.saved > 0)
    console.log(
      `(cleared ${who.key}: ${was.communities} communities, ${was.saved} saved)`,
    );
}
const community = await freshCommunity(a, b, `E2E ${stamp}`);
const second = await freshCommunity(a, b, `E2E other ${stamp}`);
const dm = await directConversation(a, b);

/** What each scenario gets. */
const t = {
  a,
  b,
  A,
  B,
  community,
  second,
  dm,
  results,
  channelUrl: (c = community, ch = c.text) => `/c/${c.id}/${ch.id}`,
  expect(ok, what) {
    if (!ok) throw new Error(what);
  },
  /** Polls `fn` until it returns something truthy; fails with `what` after `ms`. */
  async until(fn, what, ms = 10_000) {
    const end = Date.now() + ms;
    let last;
    while (Date.now() < end) {
      last = await fn();
      if (last) return last;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`${what} (waited ${ms / 1000} s)`);
  },
  log: (line) => console.log(`    ${line}`),
};

const outcome = [];
for (const s of scenarios) {
  const started = Date.now();
  console.log(`- ${s.name}`);
  const before = errors.length;
  try {
    await s.run(t);
    const pageErrors = errors.slice(before);
    if (pageErrors.length)
      throw new Error(`page errors: ${pageErrors.join(" | ")}`);
    outcome.push({ name: s.name, ok: true, ms: Date.now() - started });
    console.log(`  ok (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (e) {
    outcome.push({
      name: s.name,
      ok: false,
      ms: Date.now() - started,
      error: e.message,
    });
    console.log(`  FAILED: ${e.message.split("\n")[0]}`);
    // E2E_DEBUG=1: the whole message (what was waited for) and where.
    if (process.env.E2E_DEBUG) console.log(e.stack);
    const safe = s.name.replace(/[^\w-]+/g, "-");
    await A.screenshot({ path: join(results, `${safe}-A.png`) }).catch(
      () => {},
    );
    await B.screenshot({ path: join(results, `${safe}-B.png`) }).catch(
      () => {},
    );
  }
  // Each scenario starts out of any call, wherever it was left.
  for (const p of [A, B])
    await p
      .getByRole("button", { name: "Leave call" })
      .click({ timeout: 1000 })
      .catch(() => {});
}

await browser.close();
// Every community the run made, the scenarios' own ones too.
if (!flag("--keep"))
  for (const c of madeCommunities)
    await api(`/api/communities/${c.id}`, {
      method: "DELETE",
      cookie: c.cookie,
    }).catch(() => {});

const failed = outcome.filter((o) => !o.ok);
console.log(
  `\n${outcome.length - failed.length}/${outcome.length} passed` +
    (failed.length
      ? `; failed: ${failed.map((f) => f.name).join(", ")} (screenshots in results/)`
      : ""),
);
process.exit(failed.length ? 1 : 0);
