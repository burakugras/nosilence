// SPDX-License-Identifier: AGPL-3.0-only
// Saved messages and forwarding (ADR 0043): B saves A's message (with a
// picture), finds it in the saved panel from another page and after a
// reload, and opens it there. B forwards it with a note to the direct
// conversation with A and to the voice channel's chat: the copies carry the
// picture (a new file), say where they came from, and A, who is in that
// community, opens the original from the copy. A deleted message leaves the
// saved list.
import { deflateSync, crc32 } from "node:zlib";
import { APP, freshCommunity } from "../lib/api.mjs";

/** A small PNG, one colour. */
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      raw.set([60, 140, 220], y * (w * 3 + 1) + 1 + x * 3);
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

const messages = (page) => page.getByRole("list", { name: "Messages" }).first();
const savedPanel = (page) =>
  page.getByRole("complementary", { name: "Saved messages" });

export default {
  name: "save-forward",
  async run(t) {
    const { A, B } = t;
    const tag = `sf${Date.now().toString(36)}`;
    const community = `E2E save ${tag}`;
    const c = await freshCommunity(t.a, t.b, community);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // A writes a message with a picture.
    const text = `Plans ${tag} Saturday`;
    await A.locator(
      ".composer-area input[type=file]:not([accept])",
    ).setInputFiles([
      { name: "map.png", mimeType: "image/png", buffer: png(120, 80) },
    ]);
    await A.getByRole("textbox", { name: /^Message / }).fill(text);
    await A.getByRole("textbox", { name: /^Message / }).press("Enter");
    const itemB = messages(B).locator("li", { hasText: text });
    await itemB.locator("img").waitFor({ timeout: 15_000 });

    // B saves it.
    await itemB.hover();
    await itemB.getByRole("button", { name: "Save message" }).click();
    await itemB
      .getByRole("button", { name: "Remove from saved" })
      .waitFor({ timeout: 10_000 });
    // Marked on the message itself, not only on its tool.
    await itemB.getByRole("img", { name: "Saved", exact: true }).waitFor({ timeout: 10_000 });
    await B.mouse.move(0, 0);
    await itemB.screenshot({ path: `${t.results}/saved-mark-B.png` });
    t.expect(true, "B saves a message; it shows as saved");

    // The saved panel, from the friends page, opens it in its channel.
    await B.goto(APP + "/");
    await B.getByRole("button", { name: "Saved messages" }).click();
    const hit = savedPanel(B).getByRole("button", { name: new RegExp(text) });
    await hit.waitFor({ timeout: 10_000 });
    t.expect(
      (await hit.textContent()).includes(`#general · ${community}`),
      "the saved panel names its channel and community",
    );
    await hit.click();
    await B.waitForURL(/\/c\/.+\?m=/, { timeout: 10_000 });
    await messages(B)
      .locator("li", { hasText: text })
      .waitFor({ timeout: 10_000 });
    t.expect(true, "a saved message opens where it is");

    // Still saved after a reload.
    await B.reload();
    await messages(B)
      .locator("li", { hasText: text })
      .getByRole("button", { name: "Remove from saved", includeHidden: true })
      .waitFor({ state: "attached", timeout: 15_000 });
    t.expect(true, "saved stays after a reload");

    // B forwards it with a note to the conversation with A and the voice chat.
    const itemB2 = messages(B).locator("li", { hasText: text });
    await itemB2.hover();
    await itemB2.getByRole("button", { name: "Forward message" }).click();
    const dialog = B.getByRole("dialog", { name: "Forward message" });
    await dialog.getByText("1 file").waitFor({ timeout: 10_000 });
    await dialog
      .locator(".forward-target", { hasText: "Direct messages" })
      .filter({ hasText: "E2E A" })
      .first()
      .click({ timeout: 10_000 });
    await dialog.getByRole("searchbox").fill("General chat");
    await dialog
      .locator(".forward-target", { hasText: community })
      .first()
      .click();
    t.expect(
      (await dialog.getByText("2 of 5 picked.").count()) === 1,
      "two places picked",
    );
    await dialog.getByLabel("Add a message (optional)").fill(`look ${tag}`);
    await dialog.getByRole("button", { name: "Forward" }).click();
    await dialog.waitFor({ state: "detached", timeout: 30_000 });

    // A sees the copy in the conversation: the picture, the origin, the note.
    await A.goto(`${APP}/messages/${t.dm}`);
    const copy = messages(A).locator("li", { hasText: text }).last();
    await copy.getByText("Forwarded").waitFor({ timeout: 15_000 });
    await A.waitForFunction(
      (t) =>
        [...document.querySelectorAll('[aria-label="Messages"] li')]
          .filter((li) => li.textContent.includes(t))
          .some((li) =>
            [...li.querySelectorAll("img")].some((i) => i.naturalWidth > 0),
          ),
      text,
      { timeout: 15_000 },
    );
    t.expect(true, "the copy carries the picture, sealed again");
    await messages(A)
      .locator("li", { hasText: `look ${tag}` })
      .waitFor({ timeout: 10_000 });
    t.expect(true, "the note follows as its own message");
    const from = copy.getByRole("button", {
      name: new RegExp(`From #general · ${community}`),
    });
    await from.click();
    await A.waitForURL(/\/c\/.+\?m=/, { timeout: 10_000 });
    t.expect(true, "a reader who is there opens the original from the copy");

    // The voice channel's chat got one too.
    await A.goto(APP + t.channelUrl(c));
    await A.getByRole("link", { name: /^General chat/ }).click();
    await messages(A)
      .locator("li", { hasText: text })
      .getByText("Forwarded")
      .waitFor({ timeout: 15_000 });
    t.expect(true, "forwarded to two places at once");

    // A deletes the original: it leaves B's saved list.
    await A.goto(APP + t.channelUrl(c));
    const original = messages(A).locator("li", { hasText: text }).first();
    await original.hover();
    await original.getByRole("button", { name: "Delete message" }).click();
    await messages(A)
      .locator("li", { hasText: text })
      .waitFor({ state: "detached", timeout: 10_000 });
    await B.goto(APP + "/");
    await B.getByRole("button", { name: "Saved messages" }).click();
    // Earlier runs may have left saved messages of their own.
    await savedPanel(B)
      .locator(".search-hits, .search-note:not(.muted)")
      .first()
      .waitFor({ timeout: 10_000 });
    t.expect(
      (await savedPanel(B).getByText(text).count()) === 0,
      "a deleted message leaves the saved list",
    );
    await B.getByRole("button", { name: "Close saved messages" }).click();
  },
};
