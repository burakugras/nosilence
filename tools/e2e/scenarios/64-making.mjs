// SPDX-License-Identifier: AGPL-3.0-only
// Making things (ADR 0104): a missing name or title is said under its field,
// which takes the focus; a picture waiting in the composer shows small and
// its size stays on one line; a day-long poll just made says "1 day"; the
// owner's empty Stickers tab opens the settings where stickers are added.
import { deflateSync, crc32 } from "node:zlib";
import { APP, freshCommunity } from "../lib/api.mjs";

function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) raw.set([60, 140, 220], y * (w * 3 + 1) + 1 + x * 3);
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
  name: "making",
  async run(t) {
    const { A } = t;
    const c = await freshCommunity(t.a, t.b, `E2E making ${Date.now().toString(36)}`);
    await A.goto(APP + t.channelUrl(c));

    // An event without a title: said under the title, which takes the focus.
    await A.getByRole("button", { name: /^Events/ }).click();
    await A.getByRole("dialog", { name: "Events" }).getByRole("button", { name: /New event/ }).click();
    const form = A.getByRole("dialog", { name: "New event" });
    await form.getByRole("button", { name: "Create event" }).click();
    const title = form.getByLabel("Title");
    await t.until(async () => (await title.getAttribute("aria-invalid")) === "true", "the title is marked");
    const titleBox = await title.boundingBox();
    const errorBox = await form.getByText("Give the event a title.").boundingBox();
    t.expect(
      errorBox.y > titleBox.y && errorBox.y - (titleBox.y + titleBox.height) < 40,
      "the missing title is said right under it",
    );
    t.expect(await title.evaluate((el) => el === document.activeElement), "the title has the focus");
    await A.keyboard.press("Escape");
    await A.keyboard.press("Escape");

    // A picture waiting to go shows small; the size stays on one line.
    await A.locator(".composer-area input[type=file]:not([accept])").setInputFiles([
      { name: "map.png", mimeType: "image/png", buffer: png(120, 80) },
      { name: "notes-for-the-weekend-trip-final-version.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
    ]);
    const waiting = A.getByRole("list", { name: "Files to send" });
    await waiting.locator("img.pending-thumb").waitFor({ timeout: 5_000 });
    t.expect(
      await waiting.locator("img.pending-thumb").evaluate((img) => img.complete && img.naturalWidth === 120),
      "the picture shows small",
    );
    const sizes = await waiting.locator(".size").evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height),
    );
    t.expect(sizes.every((h) => h < 24), `each size is one line (${sizes})`);
    await A.screenshot({ path: `${t.results}/making-files.png` });
    for (const name of ["map.png", "notes-for-the-weekend-trip-final-version.txt"])
      await waiting.getByRole("button", { name: `Remove ${name}` }).click();

    // A day-long poll just made says "1 day".
    await A.getByRole("button", { name: "Create a poll" }).click();
    const poll = A.getByRole("dialog", { name: "Create a poll" });
    await poll.getByLabel("Question").fill("Which day?");
    await poll.getByLabel("Option 1", { exact: true }).fill("Friday");
    await poll.getByLabel("Option 2", { exact: true }).fill("Saturday");
    await poll.getByRole("button", { name: "Send poll" }).click();
    await A.getByRole("list", { name: "Messages" })
      .locator(".poll", { hasText: "Which day?" })
      .getByText(/Ends in 1 day/)
      .waitFor({ timeout: 10_000 });
    t.expect(true, 'a day-long poll just made says "1 day"');

    // The owner's empty Stickers tab opens the settings' Stickers.
    await A.getByRole("button", { name: "Send a GIF" }).click();
    const picker = A.getByRole("dialog", { name: "GIFs" });
    await picker.getByRole("tab", { name: "Stickers" }).click();
    await picker.getByRole("button", { name: "Add stickers" }).click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings.getByRole("heading", { name: "Stickers" }).waitFor({ timeout: 10_000 });
    t.expect(true, "the empty Stickers tab opens where stickers are added");

    // An empty category name: said under its field, which takes the focus.
    await settings.getByRole("button", { name: "Channels", exact: true }).click();
    await settings.getByRole("button", { name: "Add category" }).click();
    const category = settings.getByRole("textbox", { name: "New category name" });
    await settings.getByText("Type a name for the category.").waitFor({ timeout: 5_000 });
    t.expect(
      await category.evaluate((el) => el === document.activeElement && el.getAttribute("aria-invalid") === "true"),
      "the empty category name is marked and has the focus",
    );
    await A.keyboard.press("Escape");
  },
};
