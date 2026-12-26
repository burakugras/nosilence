# ADR 0149: A smaller attack surface

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0041](0041-link-previews.md) (link previews),
  [ADR 0123](0123-webhooks.md) (webhooks), [ADR 0148](0148-authorization-probe.md)
  (who may use each route)

## Context

ADR 0148 checked who may use each route. This round looked at what reaches
the server before those checks, and at what the clients will run. Most of it
was already in place: sign-in, two-step codes and every email are rate
limited; tokens are 32 random bytes; cookies are HttpOnly, Secure and
SameSite=Lax; production forces HTTPS with HSTS; link previews go to public
addresses only, with the DNS answer pinned; the client has no `innerHTML`
and opens only http(s) links. The gaps:

- **Behind a reverse proxy every client has the proxy's address.** Per-IP
  limits would count everyone together, and the traffic log (IP and port,
  kept by law) would record the proxy.
- **Links from emails and sign-in hand-offs had no limit** (email
  confirmation, password reset, two-step recovery confirm, cancel and
  finish, the desktop Google exchange and both Google sign-up completions).
  Their tokens cannot be guessed, but nothing stopped a client asking the
  database without end.
- **Form and multipart bodies were parsed** (multipart written to disk)
  before the router refused anything but JSON.
- **API answers carried no security headers.**
- **Some IPv6 ranges counted as public** for link previews: 6to4 and Teredo
  tunnels (which carry an IPv4 address, maybe a private one), site-local,
  discard and benchmarking.
- **A webhook card's link** was a plain `<a target="_blank">`: in the
  desktop app it did not go through the checked `open_link`, and it trusted
  the server's check that the URL is http(s).
- **The web client had no Content Security Policy**; the desktop app's
  lacked `object-src`, `base-uri` and `form-action`.

## Decision

- **`NosilenceWeb.Plugs.RemoteIp`** runs first in the endpoint. With
  `trusted_proxies` (addresses or CIDR ranges; `TRUSTED_PROXIES` in
  production, empty by default) it walks `X-Forwarded-For` from the right,
  skipping trusted hops, and takes the first other address; an unparsable
  entry stops the walk. The client's port comes from `client_port_header`
  (`CLIENT_PORT_HEADER`, e.g. nginx `X-Client-Port: $remote_port`) only when
  the nearest hop set it. With no trusted proxies nothing in a header is
  believed. The sign-in log and the gateway's connect log use the result.
- **A `token_ip` rule** (30 a minute per address, configuration) on every
  route in the list above, as a function plug `RateLimited.per_ip/2`.
- **`Plug.Parsers` takes JSON only** (`application/json` and `+json`, which
  the LiveKit webhook sends), with an explicit `max_body_bytes` (8 MB by
  default: a key version for a big community holds one sealed envelope per
  member).
- **`NosilenceWeb.Plugs.SecurityHeaders`** on every answer:
  `content-security-policy: default-src 'none'; frame-ancestors 'none';
  sandbox`, `x-content-type-options: nosniff`, `x-frame-options: DENY`,
  `referrer-policy: no-referrer`. No `cross-origin-resource-policy`: the
  desktop app is another origin.
- **Link previews** refuse 2002::/16, 2001::/32, 2001:2::/48, fec0::/10 and
  100::/64 too.
- **The webhook card** links only http(s) URLs and opens them with
  `openLink`, like message links and link cards.
- **The web build gets a meta CSP** (`client/csp.ts`), the desktop policy's
  twin: scripts from the app and WebAssembly only, `object-src 'none'`,
  `base-uri 'self'`, `form-action 'self'`, frames for YouTube embeds,
  `connect-src 'self' blob:` (the app reads its own blob URLs back) plus
  `VITE_CSP_CONNECT` (LiveKit and storage; the
  local services when unset). Builds only: the development server's React
  refresh needs an inline script. The desktop policy gains the same three
  directives and `blob:` in `connect-src`, which saving a GIF to favourites
  needs there too. Fonts and scripts (the clip recorder's audio worklet) are
  never inlined as `data:` URLs (`assetsInlineLimit`): both policies refuse
  them (`font-src` falls back to `default-src 'self'`, `script-src` is
  `'self'`); the desktop app's policy would refuse them too.

## Consequences

- The end-to-end suite was run against the built web client with its CSP
  (`vite preview` on the app's port, since the gateway takes only the app's
  origin). It found the three refusals above (fonts, the clip worklet, blob
  fetches), now fixed. What still fails there fails for the test, not the
  app: six scenarios read development-only hooks (`__nosilenceRoom`,
  `__nosilenceGames`, a module under `/src/`), and the accessibility check
  injects axe as an inline script. The suite still runs against the
  development server, where the CSP is not set.
- Production must set `TRUSTED_PROXIES`, `CLIENT_PORT_HEADER` and
  `VITE_CSP_CONNECT` once hosting is chosen (ROADMAP, Deferred). Until then
  a proxy in front would make all clients share one address.
- A meta CSP cannot set `frame-ancestors`; the server that hosts the web
  client should send it as a header (with the same policy).
