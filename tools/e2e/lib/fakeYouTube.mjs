// SPDX-License-Identifier: AGPL-3.0-only
// A stand-in for YouTube's embedded player (ADR 0128), served at its address
// in the test browser so no request reaches Google. It speaks the player's
// message protocol: "listening", commands, and info deliveries back.

const PLAYER = `<!doctype html><html><body style="margin:0;background:#202030;color:#fff;font:14px sans-serif">
<div id="t" style="padding:12px">Fake YouTube</div>
<script>
const q = new URLSearchParams(location.search);
const fake = {
  controls: q.get("controls"),
  state: -1, base: 0, since: 0, volume: 100, muted: false,
  time() { return this.state === 1 ? this.base + (performance.now() - this.since) / 1000 : this.base; },
  set(state) { this.base = this.time(); this.since = performance.now(); this.state = state; tell({ event: "onStateChange", info: state }); },
  play() { this.set(1); }, pause() { this.set(2); },
  seek(s) { this.base = s; this.since = performance.now(); deliver(); },
};
window.fake = fake;
let parentOrigin = "*";
const tell = (m) => parent.postMessage(JSON.stringify({ ...m, id: 1, channel: "widget" }), parentOrigin);
const deliver = () => tell({ event: "infoDelivery", info: { playerState: fake.state, currentTime: fake.time(), videoData: { title: "Fake video" } } });
let listening = false;
addEventListener("message", (e) => {
  let m; try { m = JSON.parse(e.data); } catch { return; }
  if (m.event === "listening" && !listening) {
    listening = true; parentOrigin = e.origin;
    tell({ event: "onReady" }); deliver(); setInterval(deliver, 250);
  }
  if (m.event !== "command") return;
  const [a] = m.args || [];
  if (m.func === "playVideo") fake.play();
  if (m.func === "pauseVideo") fake.pause();
  if (m.func === "seekTo") fake.seek(a);
  if (m.func === "setVolume") fake.volume = a;
  if (m.func === "mute") fake.muted = true;
  if (m.func === "unMute") fake.muted = false;
  document.getElementById("t").textContent = "Fake YouTube " + fake.state;
});
</script></body></html>`;

/**
 * Serves the fake player to `page`'s browser context; returns how many
 * requests went to YouTube's address (so a test can tell none did).
 */
export async function fakeYouTube(page) {
  const count = { requests: 0 };
  await page.context().route("https://www.youtube-nocookie.com/**", (route) => {
    count.requests++;
    return route.fulfill({ contentType: "text/html", body: PLAYER });
  });
  return count;
}

/** The fake player's frame on `page`. */
export async function playerFrame(page) {
  const handle = await page
    .locator("iframe.watch-youtube")
    .elementHandle({ timeout: 10_000 });
  return handle.contentFrame();
}

/** What the fake player on `page` is doing. */
export async function playerState(page) {
  const frame = await playerFrame(page);
  return frame.evaluate(() => ({
    state: window.fake.state,
    at: window.fake.time(),
    volume: window.fake.volume,
    muted: window.fake.muted,
    controls: window.fake.controls,
  }));
}
