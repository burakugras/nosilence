# ADR 0084: The app in four languages

- Status: accepted
- Date: 2026-12-13

## Context

Every word on the screens was written into the code in English. Burak asked
for the whole app in English, German, Turkish and Russian for now. There are
some 1,500 strings in 277 client files, plus the server's emails and errors,
so the work comes in parts, area by area.

Options for the foundation:

- **i18next** with react-i18next: widely used; plural forms (Russian has
  three), languages loaded when chosen, English as the fallback;
- **our own small layer** over `Intl.PluralRules`: no dependency, but loading,
  fallback and interpolation would be ours to keep;
- **Lingui**: extracts the strings at build time, but adds a compiler plugin
  to Vite.

Burak chose i18next, the language kept on the account, and translations
written by Claude (he reviews the Turkish).

## Decision

- **i18next 27.2.10 and react-i18next 18.0.3**, pinned exactly (both MIT, both
  older than two weeks).
- **The words are TypeScript files**, one per area and language, under
  `client/src/i18n/locales/<language>/`. English is the source. The others are
  checked against it with `satisfies Messages`, so a missing key stops the
  build. A unit test also checks for stray keys, empty strings and matching
  placeholders (`{{count}}`, `<strong>`).
- **Loading:** English is built in and is the fallback; German, Turkish and
  Russian load when chosen.
- **Choosing:**
  - Settings > Language lists each language named in itself (English,
    Deutsch, Türkçe, Русский) and switches at once.
  - The choice is kept on the device (`nosilence.language`, so the sign-in
    screens use it) and on the account (`users.locale`, `PUT /api/me/locale`).
    The account's language wins on every device.
  - Sign-up sends the language in use; the server keeps it if it is one of the
    four and drops anything else rather than refusing the sign-up.
  - `<html lang>` follows the language, so the browser can hyphenate and
    upper-case correctly (Turkish dotted İ).
- **Dates and times** follow the language (`en-GB`, `de-DE`, `tr-TR`,
  `ru-RU`), still on the 24-hour clock.
- **Following the device.** A device without a choice follows its own
  language (`navigator.languages`, the first of the four it lists, else
  English), and an account without a language takes the one in use.
- **Tests** read English: the end-to-end browser is fixed to `en-US`, whatever
  the machine's language.

### How the words are used

- Components call `useTranslation()`; modules outside React import `t` from
  `client/src/i18n`.
- Tables kept at module level (durations, categories, skin tones, error
  texts) use getters or word ids, so they read the language at render time,
  not at load time.
- Counts use i18next plurals (`_one`, `_other`; Russian also `_few`, `_many`).
  Any plural form may leave out `{{count}}`.
- Sentences with a link or bold part use `<Trans>` with named tags.
- Effects that must not run again when the language changes (loading
  messages, starting a recording) use the module `t`.
- **Never translated:** the crypto domain-separation labels
  (`nosilence … v1|…`), key names in shortcuts (Ctrl, Alt, Enter, Esc), CSS
  values and the brand name.
- `client/scripts/i18n-scan.mjs` lists text in the code that is not yet a
  word; what it still lists are SVG paths, CSS values and the labels above.

### The server

- The server's words use Gettext (`priv/gettext`, domains `default` and
  `errors`). The app sends its language in `Accept-Language`;
  `NosilenceWeb.Plugs.Locale` takes the first of the four from it, else the
  account's language, else English.
- Changeset messages are translated when the answer is written
  (`NosilenceWeb.ChangesetJSON`), with their plural for `%{count}`. Our own
  messages are listed in `NosilenceWeb.ErrorMessages` so `mix gettext.extract`
  finds them.
- Emails go out in the account's language, whatever the request's.
- A new community's starting categories and channels are named in the
  owner's language ("Metin kanalları", `#genel`).
- A 429 also carries `reason`, the refusal without "Try again in …", so the
  app can show its live countdown in any language.
- A test checks that every language has every message with the same
  `%{bindings}`.

## Consequences

- New screens write their words in all four languages, or the build fails;
  new server messages need a line in each `.po` file, or a test fails.
- German and Russian are written by Claude; a native speaker's check is in the
  Deferred list.
- The display font (Bricolage Grotesque) has no Cyrillic letters, so Russian
  headings fall back to the system's sans-serif; also in the Deferred list.
