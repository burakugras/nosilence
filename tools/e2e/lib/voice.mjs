// SPDX-License-Identifier: AGPL-3.0-only
// Joining a voice channel and measuring what a page hears.
import { APP } from "./api.mjs";

/** Opens the community and joins its first voice channel; waits until encrypted. */
export async function joinVoice(t, page, c) {
  await page.goto(APP + t.channelUrl(c));
  // Any voice channel in the channel column, whatever its category (ADR 0036).
  await page
    .locator(".side-list")
    .getByRole("button", { name: /^Join / })
    .first()
    .click();
  await page
    .getByRole("button", { name: /^Voice connected:/ })
    .waitFor({ timeout: 20_000 });
}

/**
 * How loud the others are on arrival over `ms`: the highest RMS of their
 * decrypted, decoded tracks (0-1), before this page's own volume settings.
 */
export async function heard(page, ms = 1500) {
  return page.evaluate(async (ms) => {
    const room = window.__nosilenceRoom;
    window.__e2eMeters ??= new Map();
    const meters = [];
    for (const p of room?.remoteParticipants.values() ?? [])
      for (const pub of p.audioTrackPublications.values()) {
        const track = pub.track?.mediaStreamTrack;
        if (!track) continue;
        let m = window.__e2eMeters.get(track);
        if (!m) {
          const ctx = new AudioContext();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 2048;
          ctx
            .createMediaStreamSource(new MediaStream([track]))
            .connect(analyser);
          m = { ctx, analyser, data: new Float32Array(2048) };
          window.__e2eMeters.set(track, m);
        }
        meters.push(m);
      }
    let peak = 0;
    const end = performance.now() + ms;
    while (performance.now() < end) {
      for (const m of meters) {
        await m.ctx.resume();
        m.analyser.getFloatTimeDomainData(m.data);
        let sum = 0;
        for (const v of m.data) sum += v * v;
        peak = Math.max(peak, Math.sqrt(sum / m.data.length));
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    return peak;
  }, ms);
}

/** The playback volume LiveKit applies to the other person (1 = 100 %). */
export const volumeOf = (page) =>
  page.evaluate(() => {
    const p = [
      ...(window.__nosilenceRoom?.remoteParticipants.values() ?? []),
    ][0];
    return [
      ...(p?.audioTrackPublications.values() ?? []),
    ][0]?.track?.getVolume();
  });

/** Opens the call's page from the small stage (ADR 0163): what is on is large there. */
export async function showLarge(page) {
  await page
    .getByRole("button", { name: "Show large, on the call's page" })
    .click();
  await page.locator(".stream-slot .stream-view").waitFor();
}

/** While `on`, this page opens no data message of the call, as with a missing
    key (ADR 0169). */
export const deaf = (page, on) =>
  page.evaluate((on) => {
    const manager = window.__nosilenceRoom.engine.e2eeManager;
    window.__e2eOpenData ??= manager.handleEncryptedData.bind(manager);
    window.__e2eLost = 0;
    manager.handleEncryptedData = on
      ? () => {
          window.__e2eLost++;
          return Promise.reject(new Error("no key"));
        }
      : window.__e2eOpenData;
  }, on);
/** How many it lost since. */
export const lost = (page) => page.evaluate(() => window.__e2eLost);
