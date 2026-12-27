// SPDX-License-Identifier: AGPL-3.0-only
// Files (ADR 0027): a photo is made smaller WebP, the store holds only
// encrypted bytes, the other side sees the picture (and opens it larger,
// ADR 0113) and downloads a file intact.
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { APP, call, freshCommunity } from "../lib/api.mjs";

/** A 3000×2000 PNG with a gradient, so it is not trivially small. */
function photo() {
  const w = 3000;
  const h = 2000;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      raw[row + 1 + x * 3] = (x * 255) / w;
      raw[row + 2 + x * 3] = (y * 255) / h;
      raw[row + 3 + x * 3] = ((x ^ y) & 0xff) / 2;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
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
  name: "attachments",
  async run(t) {
    const { A, B } = t;
    // Its own community: the files looked for below are the only ones there.
    const c = await freshCommunity(t.a, t.b, `E2E files ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const note = `notes ${Date.now()}\nçalışma planı: ğüşiöç\n`;
    await A.locator(".composer-area input[type=file]").setInputFiles([
      { name: "photo.png", mimeType: "image/png", buffer: photo() },
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from(note) },
    ]);
    await A.getByRole("list", { name: "Files to send" })
      .getByText("notes.txt")
      .waitFor();
    await A.getByRole("textbox", { name: /^Message / }).press("Enter");

    // B sees the picture (decrypted on the device) and the file card.
    const img = B.getByRole("img", { name: "photo.webp" });
    await img.waitFor({ timeout: 20_000 });
    await t.until(
      () => img.evaluate((i) => i.complete && i.naturalWidth > 0),
      "the picture loads for B",
    );

    // Opened larger (ADR 0113): its name and Close; Escape closes it even
    // from inside a message, and focus goes back to the picture.
    await B.getByRole("button", { name: "photo.webp, open larger" }).click();
    const viewer = B.getByRole("dialog", { name: "photo.webp" });
    await viewer.waitFor({ timeout: 10_000 });
    t.expect(
      await viewer.getByRole("button", { name: "Close" }).evaluate((b) => b === document.activeElement),
      "the picture window starts on Close",
    );
    await B.keyboard.press("Tab");
    await B.keyboard.press("Tab");
    t.expect(
      await viewer.evaluate((v) => v.contains(document.activeElement)),
      "Tab stays in the picture window",
    );
    await B.keyboard.press("Escape");
    await viewer.waitFor({ state: "detached", timeout: 5_000 });
    t.expect(
      await B.getByRole("button", { name: "photo.webp, open larger" }).evaluate(
        (b) => b === document.activeElement,
      ),
      "Escape closes it; focus is back on the picture",
    );

    // What B opened: WebP at most 2048 px.
    const size = await img.evaluate((i) => [i.naturalWidth, i.naturalHeight]);
    t.expect(
      Math.max(...size) <= 2048 && size[0] > size[1],
      `the photo is at most 2048 px (${size.join("×")})`,
    );

    // What the server holds: file ids and links only, no names or keys
    // (they are inside the message's ciphertext, ADR 0030); the stored bytes
    // are not a picture.
    const { messages } = await call(
      `/api/channels/${c.text.id}/messages`,
      { cookie: t.b.cookie },
    );
    const files =
      messages.find((m) => m.attachments?.length)?.attachments ?? [];
    t.expect(files.length === 2, "the message carries two files");
    t.expect(
      files.every((f) => Object.keys(f).sort().join() === "id,url"),
      "the server sees no file names, types or keys",
    );
    const stored = await Promise.all(
      files.map(async (f) => Buffer.from(await (await fetch(f.url)).arrayBuffer())),
    );
    t.expect(
      stored.every(
        (bytes) =>
          bytes.length > 0 &&
          !bytes.subarray(0, 4).equals(Buffer.from("RIFF")) &&
          bytes[0] !== 0x89 &&
          !bytes.includes(Buffer.from("notes")),
      ),
      "the store holds encrypted bytes only",
    );
    t.log(`photo: 3000×2000 PNG → ${size.join("×")} WebP`);

    // B downloads the text file and gets it back exactly.
    const [download] = await Promise.all([
      B.waitForEvent("download"),
      B.getByRole("button", { name: /^Download notes.txt/ }).click(),
    ]);
    const got = readFileSync(await download.path(), "utf8");
    t.expect(got === note, "the downloaded file is the same as the one sent");
  },
};
