// SPDX-License-Identifier: AGPL-3.0-only
// The HTTP API, through the Vite dev server (which proxies /api to Phoenix).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const APP = process.env.E2E_APP ?? "http://127.0.0.1:5173";
export const PHOENIX = process.env.E2E_API ?? "http://127.0.0.1:4000";

export async function api(path, { method = "GET", body, cookie } = {}) {
  const r = await fetch(APP + path, {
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
const STATE = fileURLToPath(new URL("../state.json", import.meta.url));
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

async function register(key) {
  const stamp = Date.now().toString(36);
  const creds = {
    email: `e2e-${key}-${stamp}@example.com`,
    password: "e2e password, long enough",
  };
  const display = `E2E ${key.toUpperCase()}`;
  const reg = await api("/api/accounts", {
    method: "POST",
    body: { ...creds, display_name: display, age_confirmed: true },
  });
  if (reg.status !== 201)
    throw new Error(`could not create ${key}: ${JSON.stringify(reg.json)}`);
  const box = await (await fetch(`${PHOENIX}/dev/mailbox/json`)).json();
  const mail = box.data.find((m) => JSON.stringify(m.to).includes(creds.email));
  const token = /token=([\w-]+)/.exec(mail.text_body)[1];
  await call("/api/accounts/confirm", { method: "POST", body: { token } });
  state[key] = { ...creds, username: `e2e_${key}_${stamp}` };
  save();
}

/** Signs in (making the account the first time); returns { key, cookie, user }. */
export async function account(key) {
  if (!state[key]) await register(key);
  const { email, password } = state[key];
  const session = await api("/api/session", {
    method: "POST",
    body: { email, password },
  });
  if (session.status !== 200)
    throw new Error(
      `could not sign in ${key}: ${session.status} ${JSON.stringify(session.json)}`,
    );
  const cookie = session.setCookie.split(";")[0];
  if (!session.json.user.username)
    await call("/api/me/username", {
      method: "PUT",
      body: { username: state[key].username },
      cookie,
    });
  const { user } = await call("/api/me", { cookie });
  return { key, cookie, user };
}

/** A fresh community owned by `owner` with `member` in it, and its channels. */
export async function freshCommunity(owner, member, name) {
  const { community } = await call("/api/communities", {
    method: "POST",
    cookie: owner.cookie,
    body: { name },
  });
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

/** `a` and `b` as friends (once), and their direct conversation. */
export async function directConversation(a, b) {
  // Friends, requests and blocks: whichever lists b, a is already linked.
  const listed = JSON.stringify(
    await call("/api/friends", { cookie: a.cookie }),
  );
  if (!listed.includes(b.user.id)) {
    await api("/api/friends", {
      method: "POST",
      cookie: a.cookie,
      body: { user_id: b.user.id },
    });
    await api(`/api/friends/${a.user.id}/accept`, {
      method: "POST",
      cookie: b.cookie,
    });
  }
  const { conversation } = await call("/api/conversations", {
    method: "POST",
    cookie: a.cookie,
    body: { user_id: b.user.id },
  });
  return conversation.id;
}

export const sendMessage = (user, channelId, text) =>
  call(`/api/channels/${channelId}/messages`, {
    method: "POST",
    cookie: user.cookie,
    body: { text },
  });
