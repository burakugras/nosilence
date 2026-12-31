// SPDX-License-Identifier: AGPL-3.0-only
// What is made is made once though its answer is lost, and a picture that
// would take a gigabyte once drawn is not drawn (ADR 0198).
import { deflateSync, crc32 } from "node:zlib";
import { APP, call, freshCommunity } from "../lib/api.mjs";

/** A black PNG of `side` pixels each way: tens of kilobytes, whatever its size. */
function png(side) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head[8] = 1;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.alloc((Math.ceil(side / 8) + 1) * side))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export default {
  name: "fair and once",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const c = await freshCommunity(t.a, t.b, `E2E once ${tag}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    let lose = 0;
    const numbers = [];
    const events = `**/api/communities/${c.id}/events`;
    await A.route(events, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      numbers.push(route.request().postDataJSON().client_id);
      if (lose === 0) return route.continue();
      lose--;
      // The server makes it; what it answers does not arrive.
      await route.fetch();
      return route.abort();
    });
    await A.getByRole("button", { name: /^Events/ }).click();
    await A.getByRole("dialog", { name: "Events" })
      .getByRole("button", { name: /New event/ })
      .click();
    const form = A.getByRole("dialog", { name: "New event" });
    await form.getByLabel("Title").fill(`Once ${tag}`);
    const create = form.getByRole("button", { name: "Create event" });
    // Lost each time the app asks; then the user presses again.
    lose = 3;
    await create.click();
    await form
      .getByText(/could not (connect|reach)|couldn.t connect/i)
      .waitFor();
    await create.click();
    await A.getByRole("dialog", { name: "Events" })
      .getByRole("listitem", { name: `Once ${tag}` })
      .waitFor();
    await A.unroute(events);
    const { events: made } = await call(`/api/communities/${c.id}/events`, {
      cookie: t.a.cookie,
    });
    t.expect(made.length === 1, `asked 4 times, ${made.length} events`);
    t.expect(
      numbers.length === 4 && new Set(numbers).size === 1,
      `one number: ${numbers}`,
    );
    await A.keyboard.press("Escape");

    // A changed app sends a picture as it is: 30 KB, 16,000 pixels each way.
    await A.evaluate(
      (bytes) => {
        const real = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (done) {
          HTMLCanvasElement.prototype.toBlob = real;
          done(new Blob([new Uint8Array(bytes)], { type: "image/webp" }));
        };
      },
      [...png(16_000)],
    );
    const send = async (name, words) => {
      await A.locator(".composer-area input[type=file]").setInputFiles([
        { name, mimeType: "image/png", buffer: png(300) },
      ]);
      const box = A.getByRole("textbox", { name: /^Message / });
      await box.fill(words);
      await box.press("Enter");
    };
    await send("huge.png", `huge ${tag}`);
    const row = (words) =>
      B.getByRole("list", { name: "Messages" }).locator("li", {
        hasText: words,
      });
    const huge = row(`huge ${tag}`).last();
    await huge.getByText("Could not open").waitFor({ timeout: 15_000 });
    t.expect(
      (await huge.locator(".attachment-picture img").count()) === 0,
      "the huge picture is not drawn",
    );
    await B.screenshot({ path: `${t.results}/huge-picture.png` });

    // An ordinary one after it is.
    await send("small.png", `small ${tag}`);
    const small = row(`small ${tag}`).last();
    await small.locator(".attachment-picture img").waitFor({ timeout: 15_000 });
    t.expect(true, "an ordinary picture shows");
  },
};
