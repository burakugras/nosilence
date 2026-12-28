// SPDX-License-Identifier: AGPL-3.0-only
// GIFs (ADR 0042): A adds a GIF from the device to the favorites and sends
// it with a click; B sees it moving, stars it, and sends it back from the
// favorites, which stay after a reload. GIFs stand still (with a mark) when
// the system asks for less motion or the setting is off, and play when
// pointed at. Direct messages too.
import { APP, freshCommunity } from "../lib/api.mjs";

/**
 * A small animated GIF: frames of 4-colour pixels. Its LZW data starts again
 * every two pixels, so every code stays 3 bits wide (simple and valid).
 */
function animatedGif(frames, w, h) {
  const bytes = [];
  const word = (n) => bytes.push(n & 0xff, n >> 8);
  bytes.push(...Buffer.from("GIF89a"));
  word(w);
  word(h);
  bytes.push(0xf1, 0, 0);
  bytes.push(
    0xe8,
    0x45,
    0x4c,
    0x3e,
    0xa8,
    0xd8,
    0x30,
    0x6d,
    0x78,
    0xff,
    0xff,
    0xff,
  );
  bytes.push(
    0x21,
    0xff,
    0x0b,
    ...Buffer.from("NETSCAPE2.0"),
    0x03,
    0x01,
    0,
    0,
    0,
  );
  for (const pixels of frames) {
    bytes.push(0x21, 0xf9, 0x04, 0x00);
    word(30);
    bytes.push(0, 0);
    bytes.push(0x2c);
    word(0);
    word(0);
    word(w);
    word(h);
    bytes.push(0, 2);
    const codes = [];
    for (let i = 0; i < pixels.length; i += 2)
      codes.push(4, ...pixels.slice(i, i + 2));
    codes.push(5);
    const data = [];
    let acc = 0;
    let n = 0;
    for (const c of codes) {
      acc |= c << n;
      n += 3;
      while (n >= 8) {
        data.push(acc & 0xff);
        acc >>= 8;
        n -= 8;
      }
    }
    if (n > 0) data.push(acc & 0xff);
    for (let i = 0; i < data.length; i += 255) {
      const block = data.slice(i, i + 255);
      bytes.push(block.length, ...block);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

const SIDE = 48;
const frame = (f) =>
  Array.from(
    { length: SIDE * SIDE },
    (_, i) => (((i % SIDE) >> 3) + (Math.floor(i / SIDE) >> 3) + f) % 4,
  );
const GIF = animatedGif([frame(0), frame(1), frame(2), frame(3)], SIDE, SIDE);

const messages = (page) => page.getByRole("list", { name: "Messages" }).first();

async function pickFavorite(page, name) {
  await page.getByRole("button", { name: "Send a GIF" }).click();
  await page
    .getByRole("button", { name: `Send ${name}` })
    .click({ timeout: 10_000 });
}

export default {
  name: "gifs",
  async run(t) {
    const { A, B } = t;
    const tag = `gf${Date.now().toString(36)}`;
    const c = await freshCommunity(t.a, t.b, `E2E gifs ${tag}`);
    const name = `dance-${tag}.gif`;
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // A adds a GIF from the device and sends it from the favorites.
    await A.getByRole("button", { name: "Send a GIF" }).click();
    t.expect(
      (await A.getByText(/No favourite GIFs yet/).count()) === 1,
      "a new account has no favourite GIFs",
    );
    await A.getByLabel("GIF files to add").setInputFiles({
      name,
      mimeType: "image/gif",
      buffer: GIF,
    });
    await A.getByRole("button", { name: `Send ${name}` }).click({
      timeout: 10_000,
    });
    t.expect(
      (await A.getByRole("dialog", { name: "GIFs" }).count()) === 0,
      "picking a GIF sends it and closes the picker",
    );

    // B sees it, moving (no still mark), as a GIF file.
    const gifB = messages(B).locator(`img[alt="${name}"]`).last();
    await gifB.waitFor({ timeout: 15_000 });
    await B.waitForFunction(
      (alt) =>
        [...document.querySelectorAll(`img[alt="${alt}"]`)].some(
          (i) => i.naturalWidth > 0,
        ),
      name,
      { timeout: 10_000 },
    );
    const itemB = messages(B)
      .locator("li", { has: B.locator(`img[alt="${name}"]`) })
      .last();
    t.expect((await itemB.locator(".gif-mark").count()) === 0, "B's GIF plays");

    // B stars it, and sends it back from the favorites.
    await itemB.locator(".attachment-gif").hover();
    await itemB.getByRole("button", { name: "Add to favourite GIFs" }).click();
    await itemB
      .getByRole("button", { name: "Remove from favourite GIFs" })
      .waitFor({ timeout: 10_000 });
    await pickFavorite(B, name);
    await A.waitForFunction(
      (alt) =>
        document.querySelectorAll(`[aria-label="Messages"] img[alt="${alt}"]`)
          .length >= 2,
      name,
      { timeout: 15_000 },
    );
    t.expect(true, "B sends the starred GIF back from the favorites");
    const lastB = messages(B)
      .locator("li", { has: B.locator(`img[alt="${name}"]`) })
      .last();
    await lastB
      .getByRole("button", { name: "Remove from favourite GIFs" })
      .waitFor({ timeout: 10_000 });
    t.expect(true, "the sent copy shows as a favorite too");

    // Favorites stay on the device.
    await B.reload();
    await B.getByRole("button", { name: "Send a GIF" }).click();
    await B.getByRole("button", { name: `Send ${name}` }).waitFor({
      timeout: 10_000,
    });
    t.expect(true, "favorites stay after a reload");
    await B.keyboard.press("Escape");

    // Less motion: still, with a mark; pointing at it plays it.
    await A.emulateMedia({ reducedMotion: "reduce" });
    const itemA = messages(A)
      .locator("li", { has: A.locator(`img[alt="${name}"]`) })
      .first();
    await itemA.locator(".gif-mark").waitFor({ timeout: 10_000 });
    t.expect(true, "a GIF stands still when the system asks for less motion");
    await itemA.locator(".attachment-gif").hover();
    await itemA
      .locator(".gif-mark")
      .waitFor({ state: "detached", timeout: 5_000 });
    t.expect(true, "pointing at a still GIF plays it");
    await A.mouse.move(0, 0);
    await A.emulateMedia({ reducedMotion: "no-preference" });

    // The setting turns playing off.
    await A.evaluate(() => localStorage.setItem("nosilence.playGifs", "off"));
    await A.reload();
    await messages(A).locator(".gif-mark").first().waitFor({ timeout: 15_000 });
    t.expect(true, "GIFs stand still while the setting is off");
    await A.evaluate(() => localStorage.removeItem("nosilence.playGifs"));

    // Direct messages too.
    await A.goto(`${APP}/messages/${t.dm}`);
    await B.goto(`${APP}/messages/${t.dm}`);
    await pickFavorite(A, name);
    await messages(B)
      .locator(`img[alt="${name}"]`)
      .last()
      .waitFor({ timeout: 15_000 });
    t.expect(true, "a favorite GIF goes in a direct message");
  },
};
