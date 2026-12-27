// SPDX-License-Identifier: AGPL-3.0-only
// Watching a video together (ADR 0127): A plays a file, B chooses their own
// copy (a different video is refused) and follows A's pause, seek and play;
// B hides and shows it again; A stops it. Then a video sent in the channel,
// played for the call; A leaving ends it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { joinVoice } from "../lib/voice.mjs";

/** A short WebM recorded in the page: a moving square, `seconds` long. */
const record = (page, seconds) =>
  page.evaluate(async (seconds) => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const g = canvas.getContext("2d");
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const started = performance.now();
    const draw = () => {
      const t = (performance.now() - started) / 1000;
      g.fillStyle = "#1b1b2f";
      g.fillRect(0, 0, 320, 180);
      g.fillStyle = "#7c5cff";
      g.fillRect(20 + ((t * 60) % 260), 60, 40, 40);
    };
    // A timer, not animation frames: those pause in a page out of sight.
    const timer = setInterval(draw, 33);
    rec.start(250);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    const done = new Promise((r) => (rec.onstop = r));
    rec.stop();
    clearInterval(timer);
    await done;
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }, seconds);

/** The length the browser finds in a video, in seconds. */
const lengthOf = (page, video) =>
  page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const v = document.createElement("video");
    v.muted = true;
    const src = URL.createObjectURL(new Blob([bytes], { type: "video/webm" }));
    try {
      return await new Promise((done) => {
        v.onerror = () => done(0);
        // A recording does not say its length until its end was looked at.
        v.ondurationchange = () => Number.isFinite(v.duration) && done(v.duration);
        v.onloadedmetadata = () => (v.currentTime = Number.MAX_SAFE_INTEGER);
        v.src = src;
      });
    } finally {
      URL.revokeObjectURL(src);
    }
  }, video.toString("base64"));

/**
 * The recording, made once and kept in the temp folder: it takes as long as
 * it plays. On a busy computer one can come out short or broken, so it is
 * looked at before it is kept.
 */
async function film(page, seconds) {
  const path = join(tmpdir(), `nosilence-e2e-film-${seconds}.webm`);
  if (existsSync(path)) return readFileSync(path);
  for (let i = 0; i < 3; i++) {
    const video = Buffer.from(await record(page, seconds), "base64");
    const length = await lengthOf(page, video);
    if (Math.abs(length - seconds) > 1) continue;
    writeFileSync(path, video);
    return video;
  }
  throw new Error(`no good ${seconds} s recording in three tries`);
}

const time = (page) =>
  page
    .locator(".watch-view video")
    .evaluate((v) => ({ at: v.currentTime, paused: v.paused, ready: v.readyState }));

export default {
  name: "watch together",
  async run(t) {
    const { A, B } = t;
    const aName = t.a.user.display_name;
    await joinVoice(t, A);
    const ours = await film(A, 8);
    const other = await film(A, 3);
    await joinVoice(t, B);

    // A plays a file of their own.
    await A.locator("[data-testid=watch-file]").setInputFiles({
      name: "film.webm",
      mimeType: "video/webm",
      buffer: ours,
    });
    const viewA = A.getByRole("region", { name: "Video together: film.webm" });
    await viewA.waitFor({ timeout: 10_000 });
    await t.until(async () => (await time(A)).at > 0.3, "A's video plays", 10_000);

    // B is asked for their copy; a different video is refused.
    const viewB = B.getByRole("region", { name: "Video together: film.webm" });
    await viewB.waitFor({ timeout: 10_000 });
    await viewB.getByText(`${aName} plays film.webm`).waitFor();
    const pick = async (buffer) => {
      const chooser = B.waitForEvent("filechooser");
      await viewB.getByRole("button", { name: "Choose your copy" }).click();
      await (await chooser).setFiles({ name: "mine.webm", mimeType: "video/webm", buffer });
    };
    await pick(other);
    await viewB.getByRole("alert").getByText(/That is not the same video/).waitFor({
      timeout: 10_000,
    });
    await pick(ours);

    // B follows A: playing, then paused, moved back, playing again.
    await t.until(
      async () => {
        const [a, b] = [await time(A), await time(B)];
        return !b.paused && Math.abs(a.at - b.at) < 1.5;
      },
      "B plays along with A",
      10_000,
    );
    await A.locator(".watch-view video").evaluate((v) => v.pause());
    await t.until(async () => (await time(B)).paused, "B pauses with A", 5000);
    await A.locator(".watch-view video").evaluate((v) => (v.currentTime = 0.5));
    await t.until(
      async () => Math.abs((await time(B)).at - 0.5) < 0.6,
      "B moves back with A",
      5000,
    );
    await A.locator(".watch-view video").evaluate((v) => v.play());
    await t.until(
      async () => {
        const b = await time(B);
        return !b.paused && b.at > 0.6;
      },
      "B plays again with A",
      5000,
    );

    // A goes to another page: A's video carries on, nobody is sent back.
    const before = (await time(A)).at;
    const page = A.url();
    await A.getByText("Lobby", { exact: true }).first().click();
    await t.until(async () => A.url() !== page, "A is on another page", 5000);
    await t.until(
      async () => {
        const a = await time(A).catch(() => null);
        return !!a && !a.paused && a.at >= before;
      },
      "A's video carries on after moving page",
      10_000,
    );
    t.expect((await time(B)).at >= before - 1, "B is not sent back to the start");
    await A.locator(".side-list").getByText("general", { exact: true }).click();
    await t.until(async () => A.url() === page, "A is back in the channel", 5000);

    // B hides it and shows it again from the voice panel.
    await viewB.getByRole("button", { name: "Hide the video" }).click();
    await viewB.waitFor({ state: "detached" });
    await B.getByRole("button", { name: "Open the video played together" }).click();
    await viewB.waitFor();
    await t.until(async () => !(await time(B)).paused, "B plays along again", 10_000);

    // A stops it for everyone.
    await viewA.getByRole("button", { name: "Stop the video for everyone" }).click();
    await viewB.waitFor({ state: "detached", timeout: 10_000 });
    await B.getByRole("button", { name: "Together: a video or the whiteboard" }).waitFor();

    // A video sent in the channel, played for the call.
    await A.locator(".composer-area input[type=file]").setInputFiles({
      name: "clip.webm",
      mimeType: "video/webm",
      buffer: other,
    });
    await A.getByRole("list", { name: "Files to send" }).getByText("clip.webm").waitFor();
    await A.getByRole("textbox", { name: /^Message / }).press("Enter");
    const watchSent = A.getByRole("button", { name: "Watch together in the call" }).last();
    await watchSent.waitFor({ timeout: 20_000 });
    await watchSent.click();
    const sentB = B.getByRole("region", { name: "Video together: clip.webm" });
    await sentB.waitFor({ timeout: 10_000 });
    await sentB.getByText(`${aName} plays clip.webm, sent in a chat.`).waitFor();
    // B cannot start another one meanwhile.
    t.expect(
      await B.getByRole("button", { name: "Watch together in the call" }).last().isDisabled(),
      "B cannot play a second video while A's plays",
    );
    await sentB.getByRole("button", { name: "Watch along" }).click();
    await t.until(
      async () => {
        const b = await time(B);
        return b.ready >= 2 && (b.at > 0 || !b.paused);
      },
      "B watches the sent video",
      15_000,
    );

    // A leaves the call: the video ends for B.
    await A.getByRole("button", { name: "Leave call" }).click();
    await sentB.waitFor({ state: "detached", timeout: 10_000 });
  },
};
