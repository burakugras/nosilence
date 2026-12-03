// SPDX-License-Identifier: AGPL-3.0-only
// Community emoji and skin tones (ADR 0038): the owner adds an emoji in the
// settings; a member finds it with ":" in the composer and sees it in
// messages and reactions; the emoji button puts a toned emoji at the caret;
// deleting the emoji takes its reactions away.
import { deflateSync } from "node:zlib";
import { APP, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

/** A small orange star-ish square, as a real PNG. */
function picture() {
  const size = 48;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = y * (size * 3 + 1) + 1 + x * 3;
      const inside = Math.abs(x - 24) + Math.abs(y - 24) < 20;
      raw[o] = inside ? 255 : 30;
      raw[o + 1] = inside ? 140 : 30;
      raw[o + 2] = inside ? 0 : 60;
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
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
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
  name: "emoji",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E emoji ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const messagesOf = (p) => p.getByRole("list", { name: "Messages" });

    // A (owner) adds :e2e_star: in the community settings; the name comes from the file.
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    const settings = A.getByRole("dialog", { name: c.name });
    await settings.getByRole("button", { name: "Emoji", exact: true }).click();
    await settings.getByLabel("Picture (PNG, JPEG, GIF or WebP)").setInputFiles({
      name: "e2e star.png",
      mimeType: "image/png",
      buffer: picture(),
    });
    t.expect(
      (await settings.getByLabel("Name", { exact: true }).inputValue()) === "e2e_star",
      "the name comes from the file",
    );
    await settings.getByRole("button", { name: "Add emoji" }).click();
    const listed = settings.getByRole("list", { name: "Community emoji" });
    await listed.getByText(":e2e_star:").waitFor({ timeout: 15_000 });
    t.expect(
      (await settings.getByText("1 of 50 emoji").count()) === 1,
      "the settings count the emoji",
    );
    await A.keyboard.press("Escape");

    // B finds it with ":e2e_st" and sends it inside a sentence.
    const word = `star${Date.now().toString(36)}`;
    const composerB = B.getByRole("textbox", { name: /^Message / });
    await composerB.click();
    await composerB.pressSequentially("look :e2e_st");
    const options = B.getByRole("listbox", { name: "Emoji" });
    await options.getByText(":e2e_star:").waitFor({ timeout: 10_000 });
    await composerB.press("Enter");
    t.expect(
      (await composerB.inputValue()) === "look :e2e_star: ",
      "the suggestion puts :e2e_star:",
    );
    await composerB.pressSequentially(word);
    await composerB.press("Enter");
    const sentence = messagesOf(A).locator("li", { hasText: word }).last();
    await sentence.locator('img.custom-emoji[alt=":e2e_star:"]').waitFor({ timeout: 15_000 });

    // Only the emoji: drawn large.
    await composerB.fill(":e2e_star:");
    await composerB.press("Escape");
    await composerB.press("Enter");
    const alone =messagesOf(A).locator(".only-emoji").last();
    await alone.locator('img.custom-emoji[alt=":e2e_star:"]').waitFor({ timeout: 15_000 });

    // A reacts to B's sentence with it, from the Community tab.
    await sentence.hover();
    await sentence.getByRole("button", { name: "Add reaction" }).click();
    const react = A.getByRole("dialog", { name: "Add reaction" });
    await react.getByRole("button", { name: "More emoji" }).click();
    await react.getByRole("tab", { name: "Community" }).click();
    await react.getByRole("button", { name: ":e2e_star:" }).click();
    const reactionB = messagesOf(B)
      .locator("li", { hasText: word })
      .last()
      .getByRole("button", { name: /^:e2e_star: 1/ });
    await reactionB.waitFor({ timeout: 10_000 });

    // A picks a skin tone once; the composer's emoji button puts a toned 👍 at the caret.
    const composerA = A.getByRole("textbox", { name: /^Message / });
    await composerA.fill("ok  then");
    await composerA.evaluate((el) => el.setSelectionRange(3, 3));
    await A.getByRole("button", { name: "Add emoji" }).click();
    const picker = A.getByRole("dialog", { name: "Emoji" });
    await picker.getByRole("button", { name: "Skin tone: Default" }).click();
    await picker.getByRole("radio", { name: "Medium", exact: true }).click();
    await picker.getByRole("searchbox", { name: "Search emoji" }).fill("thumbs up");
    await picker.getByRole("button", { name: "thumbs up" }).click();
    t.expect(
      (await composerA.inputValue()) === "ok 👍🏽 then",
      "the toned emoji goes in at the caret",
    );
    const toned = await say(A, `ok 👍🏽 then ${word}`);
    t.expect(!!toned, "the toned emoji is sent");
    await composerA.fill("");

    // A deletes the emoji: B's reaction goes, the sentence keeps its name as text.
    await A.locator(".community-header .community-name").click();
    await A.getByRole("dialog", { name: `${c.name} menu` })
      .getByRole("button", { name: "Community settings" })
      .click();
    await settings.getByRole("button", { name: "Emoji", exact: true }).click();
    // The runner accepts the "Delete :e2e_star:?" confirmation.
    await listed.getByRole("button", { name: "Delete" }).click();
    await settings.getByText("0 of 50 emoji").waitFor({ timeout: 10_000 });
    await reactionB.waitFor({ state: "detached", timeout: 10_000 });
    await messagesOf(B)
      .locator("li", { hasText: word })
      .first()
      .getByText(":e2e_star:")
      .waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");
  },
};
