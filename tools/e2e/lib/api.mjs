// SPDX-License-Identifier: AGPL-3.0-only
// The HTTP API, through the run's own client server (lib/client.mjs), which
// passes /api on to Phoenix.
import { argon2Sync, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The app's address in the browser: the one the server knows (links, allowed
 * origins). lib/browser.mjs has Chrome open the run's own server for it.
 */
export const APP = process.env.E2E_APP ?? "http://127.0.0.1:5173";
export const PHOENIX = process.env.E2E_API ?? "http://127.0.0.1:4000";
/** Where the client is really served; run.mjs sets it. */
export const SERVED = process.env.E2E_SERVED ?? APP;

export async function api(path, { method = "GET", body, cookie } = {}) {
  const r = await fetch(SERVED + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: r.status, json, setCookie: r.headers.get("set-cookie") };
}

/** Like `api`, but fails unless the status is 2xx; returns the JSON. */
export async function call(path, options) {
  const r = await api(path, options);
  if (r.status < 200 || r.status > 299)
    throw new Error(
      `${options?.method ?? "GET"} ${path}: ${r.status} ${JSON.stringify(r.json)}`,
    );
  return r.json;
}

// Two accounts made once and reused (state.json, ignored by Git): making
// accounts sends confirmation email, which is rate limited (20 an hour).
// Each worker of a run has its own two, so workers do not clear or read each
// other's.
const worker = Number(process.env.E2E_WORKER ?? 1);
const STATE = fileURLToPath(
  new URL(
    worker > 1 ? `../state-${worker}.json` : "../state.json",
    import.meta.url,
  ),
);
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));
// Accounts made before login keys (ADR 0029) cannot sign in any more.
const FORMAT = 2;

/**
 * The login key the apps derive from a password (ADR 0029): Argon2id, 64 MiB,
 * 3 passes; its first 32 bytes, Base64. The client tests check it matches.
 */
export function loginKey(password, salt) {
  const out = argon2Sync("argon2id", {
    message: password,
    nonce: Buffer.from(salt, "base64"),
    parallelism: 1,
    tagLength: 64,
    memory: 64 * 1024,
    passes: 3,
  });
  return out.subarray(0, 32).toString("base64");
}

async function register(key, { kept = true } = {}) {
  const stamp = Date.now().toString(36);
  const creds = {
    email: `e2e-${key}-${stamp}@example.com`,
    password: "e2e password, long enough",
  };
  const key_salt = randomBytes(16).toString("base64");
  const reg = await api("/api/accounts", {
    method: "POST",
    body: {
      email: creds.email,
      password: loginKey(creds.password, key_salt),
      key_salt,
      display_name: `E2E ${key.toUpperCase()}`,
      age_confirmed: true,
    },
  });
  if (reg.status !== 201)
    throw new Error(`could not create ${key}: ${JSON.stringify(reg.json)}`);
  // The email goes out after the answer (ADR 0196).
  let mail;
  for (let i = 0; !mail && i < 50; i++) {
    if (i > 0) await new Promise((done) => setTimeout(done, 100));
    const box = await (await fetch(`${PHOENIX}/dev/mailbox/json`)).json();
    mail = box.data.find((m) => JSON.stringify(m.to).includes(creds.email));
  }
  if (!mail) throw new Error(`no email came for ${key}`);
  const token = /token=([\w-]+)/.exec(mail.text_body)[1];
  await call("/api/accounts/confirm", {
    method: "POST",
    body: { token, password: loginKey(creds.password, key_salt) },
  });
  const made = { ...creds, username: `e2e_${key}_${stamp}`, format: FORMAT };
  if (!kept) return made;
  state[key] = made;
  save();
  return made;
}

/**
 * The account `key` (made the first time): { key, email, password, username }.
 * It signs in through the app's sign-in page (`signedInPage`), which also
 * opens its keys on that browser; `cookie` and `user` are set then.
 */
export async function account(key) {
  if (state[key]?.format !== FORMAT) await register(key);
  return { key, ...state[key] };
}

/**
 * A new account for this run only, not kept for the next: for scenarios
 * whose emails would meet the server's limit of a few an hour per address
 * if every run used the same one.
 */
export async function freshAccount(key) {
  return { key, ...(await register(key, { kept: false })) };
}

/** A fresh community owned by `owner` with `member` in it, and its channels. */
/**
 * Every community a run made, with its owner's cookie: run.mjs deletes them
 * at the end, so the test accounts do not gather hundreds of them (each one
 * slows the lists that cover all of a user's communities).
 */
export const madeCommunities = [];

export async function freshCommunity(owner, member, name) {
  const { community } = await call("/api/communities", {
    method: "POST",
    cookie: owner.cookie,
    body: { name },
  });
  madeCommunities.push({ id: community.id, cookie: owner.cookie });
  const invite = await call(`/api/communities/${community.id}/invites`, {
    method: "POST",
    cookie: owner.cookie,
    body: {},
  });
  await call("/api/invites/accept", {
    method: "POST",
    cookie: member.cookie,
    body: { token: new URL(invite.url).searchParams.get("token") },
  });
  const { channels } = await call(`/api/communities/${community.id}`, {
    cookie: owner.cookie,
  });
  return {
    id: community.id,
    name,
    text: channels.find((c) => c.kind === "text"),
    voice: channels.find((c) => c.kind === "voice"),
  };
}

/**
 * Clears what earlier runs left on a kept account: communities it owns (a run
 * cut short does not delete its own), groups it is in, and saved messages.
 * Every run then starts from the same place, whatever the last one did: lists
 * that cover all of a user's communities stay short, and an empty saved list
 * is empty (ADR 0147). Only e2e accounts call this; their direct conversation
 * stays.
 */
export async function sweep(who) {
  const { communities } = await call("/api/communities", {
    cookie: who.cookie,
  });
  const owned = communities.filter((c) => c.role === "owner");
  for (const c of owned)
    await api(`/api/communities/${c.id}`, {
      method: "DELETE",
      cookie: who.cookie,
    });
  const { conversations } = await call("/api/conversations", {
    cookie: who.cookie,
  });
  for (const c of conversations.filter((c) => c.kind === "group"))
    await api(`/api/conversations/${c.id}/members/${who.user.id}`, {
      method: "DELETE",
      cookie: who.cookie,
    });
  const { saved } = await call("/api/saved/ids", { cookie: who.cookie });
  for (const s of saved)
    await api("/api/saved", {
      method: "PUT",
      cookie: who.cookie,
      body: { kind: s.kind, id: s.id, saved: false },
    });
  return { communities: owned.length, saved: saved.length };
}

/**
 * `a` and `b` as friends, whatever a scenario that failed halfway left: a
 * request not accepted, a block, nothing.
 */
export async function befriend(a, b) {
  const has = (list) => list.some((u) => u.id === b.user.id);
  const { friends } = await call("/api/friends", { cookie: a.cookie });
  if (has(friends)) return;
  for (const [me, other] of [
    [a, b],
    [b, a],
  ])
    await api(`/api/blocks/${other.user.id}`, {
      method: "DELETE",
      cookie: me.cookie,
    });
  // If the other one asked before, asking back accepts.
  for (const [me, other] of [
    [a, b],
    [b, a],
  ])
    await api("/api/friends", {
      method: "POST",
      cookie: me.cookie,
      body: { user_id: other.user.id },
    });
  const after = await call("/api/friends", { cookie: a.cookie });
  if (!has(after.friends)) throw new Error("A and B did not become friends");
}

/** `a` and `b` as friends, and their direct conversation. */
export async function directConversation(a, b) {
  await befriend(a, b);
  const { conversation } = await call("/api/conversations", {
    method: "POST",
    cookie: a.cookie,
    body: { user_id: b.user.id },
  });
  return conversation.id;
}
