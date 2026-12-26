# ADR 0150: Static security analysis with Sobelow

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0148](0148-authorization-probe.md) (who may use each route),
  [ADR 0149](0149-attack-surface.md) (attack surface)

## Context

The security round's last part: a tool that reads the server's code for
the known Phoenix mistakes (SQL built from input, responses whose type
comes from outside, unsafe configuration) on every change, so a mistake a
review misses is still caught.

## Decision

- **Sobelow 0.19.0** (Apache-2.0), development and test only, no runtime
  dependencies. 0.20.0 is newer but under two weeks old.
- **`mix sobelow` in CI**, after `mix hex.audit`. `.sobelow-conf` fails the
  run on any finding, low confidence included, and honours skip comments.
- **Every finding of the first run was reviewed**; none is a hole:
  - *SQL.Query* in `CommunityStats.voice_rows/3`: a constant query string,
    every value passed as a parameter.
  - *XSS.ContentType* and *XSS.SendResp* in
    `LinkPreviewController.image/2`: the type sent back is one of four
    raster picture types (`LinkPreviews.acceptable?/2`, now public and
    tested to refuse SVG and HTML), and every answer has `nosniff` and a
    sandboxing CSP (ADR 0149).
  - *Config.CSWH* on the gateway socket: `check_origin` is
    `allowed_origin?/1`, which Sobelow cannot follow.
- **A reviewed finding is skipped in the code**: a `# sobelow_skip [...]`
  comment on the function, with the reason in the comment above it (a
  reason on the skip line itself stops Sobelow parsing the file, and the
  file is then silently not scanned). Changing the function keeps the
  skip, so the comment says what was checked.
- **Config.CSWH is ignored in `.sobelow-conf`** (a configuration finding
  cannot be skipped by a comment). A test holds it instead: the endpoint's
  only socket checks the Origin with `allowed_origin?/1` and has no
  long-polling.
- Sobelow's fingerprint file (`--mark-skip-all`) is not used: it records
  paths, which differ between Windows and the CI runner.

## Consequences

- A new finding fails CI; it is fixed, or reviewed and skipped with its
  reason.
- Sobelow sees only patterns; it does not replace the authorization probe
  (ADR 0148) or the attack-surface tests (ADR 0149).
