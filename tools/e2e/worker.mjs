// SPDX-License-Identifier: AGPL-3.0-only
// One worker of a run (run.mjs starts it): a browser with A and B signed in.
// It asks for a scenario, runs it, reports, and asks for the next. Its fresh
// communities (owned by A, with B in them) mean scenarios never depend on what
// an earlier run left behind; the accounts are reused.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "node:util";
import {
  api,
  account,
  befriend,
  directConversation,
  freshCommunity,
  madeCommunities,
  sweep,
} from "./lib/api.mjs";
import { launch, signedInPage } from "./lib/browser.mjs";

const results = fileURLToPath(new URL("./results", import.meta.url));

// Lines go to run.mjs with the scenario's outcome: workers do not mix theirs.
let lines = [];
console.log = (...parts) => lines.push(format(...parts));
const send = (message) => {
  process.send(lines.length ? { ...message, lines } : message);
  lines = [];
};
// Without run.mjs there is nothing to do (it was stopped).
process.on("disconnect", () => process.exit(1));

const stamp = new Date().toISOString().slice(11, 19);
const a = await account("a");
const b = await account("b");
const browser = await launch({ headful: process.argv.includes("--headful") });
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

async function run(s) {
  const started = Date.now();
  const before = errors.length;
  const done = (rest) => ({ name: s.name, ms: Date.now() - started, ...rest });
  try {
    await s.run(t);
    const pageErrors = errors.slice(before);
    if (pageErrors.length)
      throw new Error(`page errors: ${pageErrors.join(" | ")}`);
    return done({ ok: true });
  } catch (e) {
    const failed = done({ ok: false, error: e.message });
    // E2E_DEBUG=1: the whole message (what was waited for) and where.
    if (process.env.E2E_DEBUG) console.log(e.stack);
    const safe = s.name.replace(/[^\w-]+/g, "-");
    for (const [who, page] of Object.entries({ A, B }))
      await page
        .screenshot({ path: join(results, `${safe}-${who}.png`) })
        .catch(() => {});
    return failed;
  }
}

/**
 * Each scenario starts from the same page, however the last one ended (one
 * that failed did not put its window's size back): out of any call, online,
 * nothing intercepted, nothing still being sent. The app holds on to its page
 * while a message is on its way (ADR 0206): left then, the next scenario's
 * first page would not open.
 */
async function tidy(page) {
  await page
    .waitForFunction(
      () =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
      null,
      { timeout: 5_000 },
    )
    .catch(() => {});
  await page.context().setOffline(false);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.context().unrouteAll({ behavior: "ignoreErrors" });
  await page.emulateMedia({ colorScheme: null, reducedMotion: null });
  await page.setViewportSize({ width: 1280, height: 900 });
  const leave = page.getByRole("button", { name: "Leave call" });
  if (await leave.count().catch(() => 0))
    await leave.click({ timeout: 1000 }).catch(() => {});
}

async function finish() {
  await browser.close();
  // Every community the run made, the scenarios' own ones too.
  if (!process.argv.includes("--keep"))
    await Promise.all(
      madeCommunities.map((c) =>
        api(`/api/communities/${c.id}`, {
          method: "DELETE",
          cookie: c.cookie,
        }).catch(() => {}),
      ),
    );
  process.exit(0);
}

process.on("message", async ({ file, end }) => {
  if (end) return finish();
  const outcome = await run((await import(`./scenarios/${file}`)).default);
  await Promise.all([A, B].map(tidy));
  await befriend(a, b);
  send({ outcome, ready: true });
});
send({ ready: true });
