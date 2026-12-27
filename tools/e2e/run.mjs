// SPDX-License-Identifier: AGPL-3.0-only
// Runs the end-to-end scenarios against the running development stack, side by
// side: each worker (worker.mjs) has its own browser and its own two accounts,
// and takes the next scenario when it is done with one (ADR 0156).
import { fork } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { freemem } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PHOENIX } from "./lib/api.mjs";
import { serveClient } from "./lib/client.mjs";
import { longestFirst, remember } from "./lib/durations.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = value("--only")?.split(",");
const WORKERS = 3;
const wanted = Number(value("--workers") ?? WORKERS);
if (!Number.isInteger(wanted) || wanted < 1) {
  console.error("--workers takes a whole number from 1.");
  process.exit(2);
}

const here = fileURLToPath(new URL(".", import.meta.url));
const results = join(here, "results");
rmSync(results, { recursive: true, force: true });
mkdirSync(results, { recursive: true });

const files = readdirSync(join(here, "scenarios"))
  .filter((f) => f.endsWith(".mjs"))
  .sort();
const fileOf = new Map();
for (const f of files) {
  const { name } = (await import(`./scenarios/${f}`)).default;
  if (fileOf.has(name)) {
    console.error(`Two scenarios are called "${name}": ${fileOf.get(name)}, ${f}`);
    process.exit(2);
  }
  if (!only || only.some((o) => name.includes(o))) fileOf.set(name, f);
}
if (fileOf.size === 0) {
  console.error(`No scenario matches ${only}. Scenarios: ${files.join(", ")}`);
  process.exit(2);
}

const up = await fetch(`${PHOENIX}/api/auth/providers`).catch(() => null);
if (up?.status !== 200) {
  console.error(`The server is not answering at ${PHOENIX}. See README.md.`);
  process.exit(2);
}

const began = Date.now();
const client = await serveClient();
const queue = longestFirst([...fileOf.keys()]);
const total = queue.length;
const outcome = [];
const count = Math.min(wanted, total);
console.log(
  `${total} scenarios, ${count} at a time` +
    ` (${(freemem() / 2 ** 30).toFixed(1)} GB of memory free)`,
);

/** An error's first line, and what Playwright was waiting for. */
function reason(error) {
  const [first, ...rest] = error.split("\n");
  const waited = rest.find((l) => l.includes("waiting for"));
  return waited ? `${first} ${waited.trim()}` : first;
}

/** One worker, until the queue is empty or it ends. */
function work(number) {
  return new Promise((done) => {
    const child = fork(join(here, "worker.mjs"), args, {
      env: {
        ...process.env,
        E2E_WORKER: String(number),
        E2E_SERVED: client.url,
      },
    });
    let current;
    const report = (o, lines = []) => {
      outcome.push(o);
      const seconds = `${(o.ms / 1000).toFixed(1)} s`;
      console.log(
        [
          `- ${o.name} (${outcome.length}/${total})`,
          ...lines,
          o.ok
            ? `  ok (${seconds})`
            : `  FAILED after ${seconds}: ${reason(o.error)}`,
        ].join("\n"),
      );
    };
    child.on("message", (m) => {
      if (m.lines && !m.outcome) console.log(m.lines.join("\n"));
      if (m.outcome) {
        report(m.outcome, m.lines);
        current = undefined;
      }
      if (m.ready) {
        const name = queue.shift();
        if (name) current = { name, at: Date.now() };
        child.send(name ? { file: fileOf.get(name) } : { end: true });
      }
    });
    child.on("exit", (code) => {
      if (current)
        report({
          name: current.name,
          ok: false,
          ms: Date.now() - current.at,
          error: `worker ${number} ended (exit code ${code})`,
        });
      else if (code) console.log(`Worker ${number} ended (exit code ${code}).`);
      done();
    });
  });
}

await Promise.all(Array.from({ length: count }, (_, i) => work(i + 1)));
await client.close();
remember(outcome);

const failed = outcome.filter((o) => !o.ok);
console.log(
  `\n${outcome.length - failed.length}/${total} passed in ${Math.round((Date.now() - began) / 1000)} s` +
    (failed.length
      ? `; failed: ${failed.map((f) => f.name).join(", ")} (screenshots in results/)`
      : "") +
    (queue.length ? `; not run: ${queue.join(", ")}` : ""),
);
process.exit(failed.length || queue.length ? 1 : 0);
