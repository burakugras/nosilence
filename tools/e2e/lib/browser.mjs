// SPDX-License-Identifier: AGPL-3.0-only
// Chrome with a fake microphone (spoken sentences) and fake screen capture.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { APP } from "./api.mjs";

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
    ],
  });
}

/** A signed-in page for `who` ({ key, cookie, user }); page errors are collected. */
export async function signedInPage(browser, who, errors) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    permissions: ["microphone"],
    acceptDownloads: true,
  });
  const i = who.cookie.indexOf("=");
  await ctx.addCookies([
    {
      name: who.cookie.slice(0, i),
      value: who.cookie.slice(i + 1),
      domain: new URL(APP).hostname,
      path: "/",
    },
  ]);
  await ctx.addInitScript(() => {
    // No browser notification prompt in the way.
    localStorage.setItem("nosilence.notificationPrompt", "dismissed");
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${who.key}: ${e.message}`));
  page.on("dialog", (d) => void d.accept());
  return page;
}
