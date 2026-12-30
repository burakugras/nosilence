// SPDX-License-Identifier: AGPL-3.0-only
// The media gallery (ADR 0162): a channel's pictures and files, opened on the
// device, in a panel on the right; a picture opens larger and leads to its
// message; new and deleted ones follow; a conversation has its own.
import { readFileSync } from "node:fs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { APP, freshCommunity } from "../lib/api.mjs";
import { confirmIn } from "../lib/confirm.mjs";
import { png } from "../lib/png.mjs";
import { messageAction, say, settled } from "../lib/ui.mjs";

const picture = (name, sky, ground) => ({
  name: `${name}.png`,
  mimeType: "image/png",
  buffer: png(400, 300, (x, y) =>
    y > 180 + 30 * Math.sin(x / 50) ? ground : sky,
  ),
});

export default {
  name: "media gallery",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const c = await freshCommunity(t.a, t.b, `E2E media ${tag}`);
    for (const p of [A, B]) {
      await p.goto(APP + t.channelUrl(c));
      await settled(p);
    }
    const send = async (page, files) => {
      await page
        .locator(".composer-area input[type=file]")
        .setInputFiles(files);
      await page.getByRole("list", { name: "Files to send" }).waitFor();
      // Ten files a minute (ADR 0027): scenarios before this one may have used
      // some, so a refused send is tried again when the minute is over.
      const waiting = page.getByRole("list", { name: "Files to send" });
      const box = page.getByRole("textbox", { name: /^Message / });
      for (let tries = 0; ; tries++) {
        await box.press("Enter");
        try {
          await waiting.waitFor({ state: "detached", timeout: 12_000 });
          return;
        } catch (e) {
          if (tries === 5) throw e;
        }
      }
    };
    const note = `the plan ${tag}`;
    await send(A, [
      picture("sea", [120, 190, 240], [30, 90, 160]),
      picture("dunes", [250, 200, 140], [200, 120, 60]),
      { name: "plan.txt", mimeType: "text/plain", buffer: Buffer.from(note) },
    ]);
    await send(B, [
      picture("forest", [200, 230, 210], [40, 120, 70]),
      {
        name: "clip.mp4",
        mimeType: "video/mp4",
        buffer: Buffer.alloc(90_000, 1),
      },
    ]);

    await B.getByRole("button", { name: "Media and files" }).click();
    const panel = B.getByRole("complementary", { name: "Media and files" });
    const tiles = panel.locator(".media-tile");
    await t.until(
      async () => (await tiles.count()) === 4,
      "three pictures and a video",
    );
    await t.until(
      async () => (await panel.locator(".media-tile img").count()) === 3,
      "the pictures are opened on the device",
    );
    for (const theme of ["light", "dark"]) {
      await setLook(B, theme, "violet");
      const flaws = await axeViolations(B);
      t.expect(flaws.length === 0, `axe ${theme}: ${flaws.join("\n")}`);
      await B.screenshot({ path: `${t.results}/media-gallery-${theme}.png` });
    }
    await setLook(B, "light", "violet");
    // Narrow, and with large text: nothing sticks out sideways.
    const inside = () =>
      panel.evaluate(
        (e) =>
          e.scrollWidth <= e.clientWidth &&
          innerWidth >= e.getBoundingClientRect().right,
      );
    await B.setViewportSize({ width: 700, height: 800 });
    await settled(B);
    t.expect(await inside(), "the panel fits a narrow window");
    await B.screenshot({ path: `${t.results}/media-gallery-narrow.png` });
    await B.setViewportSize({ width: 1280, height: 900 });
    await settled(B);

    // Larger, with who sent it; then its message in the chat.
    await panel.getByRole("button", { name: /^sea/ }).click();
    const viewer = B.getByRole("dialog", { name: /^sea/ });
    await viewer.getByText(t.a.user.display_name).waitFor();
    await viewer.locator("img").waitFor();
    await B.screenshot({ path: `${t.results}/media-gallery-viewer.png` });
    await viewer.getByRole("button", { name: "Show in chat" }).click();
    await viewer.waitFor({ state: "detached" });
    await B.locator("li[data-lit]").first().waitFor({ timeout: 5_000 });
    t.expect(await panel.isVisible(), "the gallery stays beside the chat");

    // The files, downloaded as they were sent.
    await panel.getByText("Files", { exact: true }).click();
    await B.screenshot({ path: `${t.results}/media-gallery-files.png` });
    const [download] = await Promise.all([
      B.waitForEvent("download"),
      panel.getByRole("button", { name: /^Download plan.txt/ }).click(),
    ]);
    t.expect(
      readFileSync(await download.path(), "utf8") === note,
      "the file comes as it was sent",
    );

    // Live: a new picture shows, a deleted message's go.
    await panel.getByText("Media", { exact: true }).click();
    await send(A, [picture("night", [30, 30, 70], [10, 10, 30])]);
    await t.until(
      async () => (await tiles.count()) === 5,
      "a new picture shows",
    );
    const last = A.getByRole("list", { name: "Messages" })
      .locator("li[data-message-id]")
      .last();
    await messageAction(last, "Delete message");
    await confirmIn(A, "Delete");
    await t.until(
      async () => (await tiles.count()) === 4,
      "a deleted one goes",
    );

    // The panel gives way to another, and shows a conversation's own files.
    await B.getByRole("button", { name: "Saved messages" }).click();
    await panel.waitFor({ state: "detached" });
    await B.getByRole("button", { name: "Media and files" }).click();
    await panel.waitFor();
    await A.goto(`${APP}/messages/${t.dm}`);
    await say(A, `a picture for you ${tag}`);
    await send(A, [picture(`dm-${tag}`, [240, 180, 200], [150, 60, 100])]);
    await B.goto(`${APP}/messages/${t.dm}`);
    await B.getByRole("button", { name: "Media and files" }).click();
    await panel
      .getByRole("button", { name: new RegExp(`^dm-${tag}`) })
      .waitFor();
    t.expect(
      (await panel.getByRole("button", { name: /^forest/ }).count()) === 0,
      "only the conversation's own",
    );
    // In a narrow window the panel lies over the chat, so it steps aside.
    await B.setViewportSize({ width: 700, height: 800 });
    await panel.getByRole("button", { name: new RegExp(`^dm-${tag}`) }).click();
    await B.getByRole("button", { name: "Show in chat" }).click();
    await panel.waitFor({ state: "detached" });
    await B.locator("li[data-lit]").first().waitFor({ timeout: 5_000 });
    await B.setViewportSize({ width: 1280, height: 900 });
    await B.getByRole("button", { name: "Media and files" }).click();
    await panel.getByRole("button", { name: "Close media and files" }).click();
    await panel.waitFor({ state: "detached" });
  },
};
