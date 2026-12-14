// SPDX-License-Identifier: AGPL-3.0-only
// Community stickers (ADR 0065): the owner adds one in the settings; a member
// sends it from the GIF picker's Stickers tab, as a message of its own, and
// everyone sees it drawn large; once deleted, the message says so.
import { confirmIn } from "../lib/confirm.mjs";
import { deflateSync } from "node:zlib";
import { APP, freshCommunity } from "../lib/api.mjs";

/** A wide blue diamond on a dark field, as a real PNG (96 × 64). */
function picture() {
  const w = 96;
  const h = 64;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const inside = Math.abs(x - 48) / 44 + Math.abs(y - 32) / 28 < 1;
      raw[o] = inside ? 40 : 20;
      raw[o + 1] = inside ? 140 : 24;
      raw[o + 2] = inside ? 255 : 40;
    }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export default {
  name: "stickers",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E stickers ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const messagesOf = (p) => p.getByRole("list", { name: "Messages" });
    const openSettings = async () => {
      await A.locator(".community-header .community-name").click();
      await A.getByRole("dialog", { name: `${c.name} menu` })
        .getByRole("button", { name: "Community settings" })
        .click();
      const settings = A.getByRole("dialog", { name: c.name });
      await settings.getByRole("button", { name: "Stickers", exact: true }).click();
      return settings;
    };

    // A (owner) adds "e2e wave"; the name comes from the file.
    const settings = await openSettings();
    await settings.getByText("0 of 30 stickers").waitFor({ timeout: 10_000 });
    await settings
      .getByLabel("Picture (PNG, JPEG, GIF or WebP; a moving one up to 512 KB)")
      .setInputFiles({ name: "e2e-wave.png", mimeType: "image/png", buffer: picture() });
    t.expect(
      (await settings.getByLabel("Name", { exact: true }).inputValue()) === "e2e wave",
      "the name comes from the file",
    );
    await settings.getByRole("button", { name: "Add sticker" }).click();
    const listed = settings.getByRole("list", { name: "Community stickers" });
    await listed.getByText("e2e wave").waitFor({ timeout: 15_000 });
    await settings.getByText("1 of 30 stickers").waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");

    // B sends it from the Stickers tab; what B was writing stays.
    const composerB = B.getByRole("textbox", { name: /^Message / });
    await composerB.fill("half written");
    await B.getByRole("button", { name: "Send a GIF" }).click();
    const picker = B.getByRole("dialog", { name: "GIFs" });
    await picker.getByRole("tab", { name: "Stickers" }).click();
    await picker.getByRole("button", { name: "Send e2e wave" }).click({ timeout: 15_000 });
    const onA = messagesOf(A).locator(".message-sticker img[alt='e2e wave']").last();
    await onA.waitFor({ timeout: 15_000 });
    const box = await onA.boundingBox();
    t.expect(
      !!box && Math.round(box.width) === 160 && Math.round(box.height) === 107,
      `drawn whole in its 160 px square (got ${box && `${box.width}×${box.height}`})`,
    );
    await messagesOf(B).locator(".message-sticker img[alt='e2e wave']").last().waitFor();
    t.expect((await composerB.inputValue()) === "half written", "the draft stays");

    // B's own sticker message has no Edit or Forward.
    const row = messagesOf(B).locator("li", { has: B.locator(".message-sticker") }).last();
    await row.hover();
    t.expect(
      (await row.getByRole("button", { name: "Edit message" }).count()) === 0 &&
        (await row.getByRole("button", { name: "Forward message" }).count()) === 0,
      "a sticker is not edited or forwarded",
    );

    // A deletes the sticker: B's message says it was removed.
    const again = await openSettings();
    await again
      .getByRole("list", { name: "Community stickers" })
      .getByRole("button", { name: "Delete" })
      .click();
    await confirmIn(A, "Delete");
    await again.getByText("0 of 30 stickers").waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");
    await messagesOf(B).getByText("Sticker removed").waitFor({ timeout: 10_000 });
  },
};
