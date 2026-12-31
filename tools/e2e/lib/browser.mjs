// SPDX-License-Identifier: AGPL-3.0-only
// Chrome with a fake microphone (spoken sentences) and fake screen capture.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { APP, SERVED, call } from "./api.mjs";

const CHROME =
  process.env.E2E_CHROME ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";

// Harvard sentences (IEEE 1969), spoken by Windows text-to-speech: speech, so
// noise suppression keeps it (a steady tone would be removed as noise).
const SENTENCES = [
  "The birch canoe slid on the smooth planks.",
  "Glue the sheet to the dark blue background.",
  "It is easy to tell the depth of a well.",
  "These days a chicken leg is a rare dish.",
  "Rice is often served in round bowls.",
  "The juice of lemons makes fine punch.",
];

/** 48 kHz mono WAV of the sentences, made once and kept in the temp folder. */
function speechWav() {
  const path = join(tmpdir(), "nosilence-e2e-speech.wav");
  if (existsSync(path)) return path;
  const text = SENTENCES.join(" ");
  execFileSync("powershell", [
    "-NoProfile",
    "-Command",
    "Add-Type -AssemblyName System.Speech; " +
      "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; " +
      "$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono); " +
      `$s.SetOutputToWaveFile('${path}', $f); $s.Speak('${text}'); $s.Dispose()`,
  ]);
  return path;
}

export async function launch({ headful }) {
  const wav = speechWav();
  return chromium.launch({
    executablePath: CHROME,
    headless: !headful,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${wav}`,
      "--autoplay-policy=no-user-gesture-required",
      // The app follows the device's language (ADR 0084); the scenarios read English.
      "--lang=en-US",
      // The app's address opens the run's own server (lib/client.mjs).
      `--host-resolver-rules=MAP ${new URL(APP).host} ${new URL(SERVED).host}`,
    ],
  });
}

/**
 * A page signed in through the sign-in page, as a person would: the password
 * also opens the account's keys there (ADR 0029). Sets `who.cookie` (for API
 * calls) and `who.user`; page errors are collected. `watch` gets the browser
 * context before anything loads.
 */
export async function signedInPage(
  browser,
  who,
  errors,
  watch = () => {},
  options = {},
) {
  const ctx = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1280, height: 900 },
    // A small screen makes everything smaller (ADR 0179): a scenario asks for one.
    screen: { width: 1920, height: 1080 },
    permissions: ["microphone", "camera"],
    acceptDownloads: true,
    ...options,
  });
  await ctx.addInitScript(() => {
    // No browser notification prompt in the way. (about:blank has no storage.)
    if (location.protocol.startsWith("http"))
      localStorage.setItem("nosilence.notificationPrompt", "dismissed");
  });
  watch(ctx);
  const page = await ctx.newPage();
  // With where it happened: one that comes once in many runs says it then.
  page.on("pageerror", (e) => {
    const at = (e.stack ?? "").split("\n").slice(1, 4).join(" ").trim();
    errors.push(`${who.key}: ${e.message} (on ${page.url()} ${at})`);
  });
  // E2E_DEBUG: the browser console's errors too (a CSP refusal shows only there).
  if (process.env.E2E_DEBUG) {
    ctx.on("console", (m) => {
      if (m.type() === "error")
        console.log(`    [${who.key} console] ${m.text().slice(0, 300)}`);
    });
  }
  // The app asks in its own dialog (ADR 0097): a browser one is a mistake.
  page.on("dialog", (d) => {
    errors.push(`${who.key}: a browser dialog: ${d.message()}`);
    void d.dismiss();
  });

  await page.goto(`${APP}/login`);
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const choose = page.getByRole("heading", { name: "Choose a username" });
  await Promise.race([
    // By class, not label: an account may speak another language (ADR 0084).
    // Attached is enough: a phone keeps it on a page of its own (ADR 0164).
    page
      .locator("nav.community-nav")
      .waitFor({ state: "attached", timeout: 20_000 }),
    choose.waitFor({ timeout: 20_000 }),
  ]);
  const session = (await ctx.cookies()).find(
    (c) => c.name === "_nosilence_session",
  );
  if (!session) throw new Error(`${who.key} did not get a session`);
  who.cookie = `${session.name}=${session.value}`;
  if (await choose.isVisible()) {
    await call("/api/me/username", {
      method: "PUT",
      body: { username: who.username },
      cookie: who.cookie,
    });
    await page.reload();
    await page.getByRole("navigation", { name: "Communities" }).waitFor();
  }
  who.user = (await call("/api/me", { cookie: who.cookie })).user;
  return page;
}
