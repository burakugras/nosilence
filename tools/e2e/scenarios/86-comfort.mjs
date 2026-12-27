// SPDX-License-Identifier: AGPL-3.0-only
// A comfortable fit (ADR 0158): what is written stays when the user goes
// elsewhere, the text size and message layout are kept, and the channel list
// and a thread can be widened.
import { APP, freshCommunity } from "../lib/api.mjs";
import { say, messageAction, settled } from "../lib/ui.mjs";

export default {
  name: "comfort",
  async run(t) {
    const { A } = t;
    await A.setViewportSize({ width: 1500, height: 800 });
    // Its own community: a message right after another scenario's would be
    // grouped under it, without a picture.
    const c = await freshCommunity(t.a, t.b, `E2E comfort ${Date.now()}`);
    await A.goto(APP + t.channelUrl(c));
    await settled(A);
    const box = () => A.locator(".composer textarea").first();
    const side = A.locator(".sidebar .side-list");
    const width = (selector) =>
      A.locator(selector).evaluate((e) => e.getBoundingClientRect().width);

    // A half-written message, the room's chat, and back.
    const root = `comfort ${Date.now()}`;
    await say(A, root);
    await box().fill("half a line");
    const row = side.locator("li.channel-entry", { hasText: "general" });
    t.expect(
      (await row.locator(".draft-mark").count()) === 0,
      "the open channel has no mark: its own box shows the draft",
    );
    await side.getByRole("link", { name: "Lobby" }).click();
    await row.locator(".draft-mark").waitFor();
    await row.getByRole("link", { name: /draft not sent/ }).click();
    await t.until(
      async () => (await box().inputValue()) === "half a line",
      "the draft is back",
    );
    // Typing goes on from its end.
    await box().focus();
    await A.keyboard.type(", and the rest");
    t.expect(
      (await box().inputValue()) === "half a line, and the rest",
      `typing goes on from the end (${await box().inputValue()})`,
    );
    await A.keyboard.press("Enter");
    await t.until(
      async () => (await box().inputValue()) === "",
      "sending empties the box",
    );
    await side.getByRole("link", { name: "Lobby" }).click();
    await settled(A);
    t.expect(
      (await row.locator(".draft-mark").count()) === 0,
      "nothing is left written once sent",
    );
    await row.getByRole("link").click();
    const message = A.locator("li[data-message-id]", { hasText: root }).last();
    await message.waitFor();

    // The channel list by the mouse, and by keyboard.
    const before = await width(".sidebar");
    const edge = A.getByRole("separator", {
      name: "Width of the channel list",
    });
    const at = await edge.boundingBox();
    await A.mouse.move(at.x + at.width / 2, 300);
    await A.mouse.down();
    await A.mouse.move(at.x + at.width / 2 + 60, 300, { steps: 4 });
    await A.mouse.up();
    const wide = await width(".sidebar");
    t.expect(
      Math.abs(wide - before - 60) <= 2,
      `the channel list is 60px wider (${before} to ${wide})`,
    );

    // A thread's own draft and width.
    await messageAction(message, "Start a thread");
    const thread = A.locator(".thread-panel");
    await thread.locator("textarea").fill("aside");
    t.expect((await box().inputValue()) === "", "a thread's draft is its own");
    const narrow = await width(".thread-panel");
    await A.getByRole("separator", { name: "Width of the thread" }).focus();
    await A.keyboard.press("ArrowRight");
    await t.until(
      async () => (await width(".thread-panel")) < narrow,
      "the arrow key makes the thread narrower",
    );
    await thread.locator("textarea").fill("");

    // Appearance: larger text, compact messages, kept over a reload.
    const size = () =>
      message.locator(".message-text").evaluate((e) => {
        return parseFloat(getComputedStyle(e).fontSize);
      });
    const picture = () =>
      message
        .locator(".gutter .avatar")
        .evaluate((e) => e.getBoundingClientRect().width);
    const was = { size: await size(), picture: await picture() };
    await A.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = A.getByRole("dialog", { name: "Settings" });
    await settings
      .locator("nav")
      .getByRole("button", { name: "Appearance" })
      .click();
    await settings
      .getByRole("radio", { name: "Larger" })
      .check({ force: true });
    await settings
      .getByRole("radio", { name: "Compact" })
      .check({ force: true });
    await A.keyboard.press("Escape");
    await A.reload();
    await message.waitFor();
    await settled(A);
    const now = { size: await size(), picture: await picture() };
    t.expect(
      now.size > was.size * 1.2,
      `the text is larger (${was.size} to ${now.size})`,
    );
    t.expect(
      now.picture < was.picture,
      `the picture is smaller (${was.picture} to ${now.picture})`,
    );
    await t.until(
      async () => Math.abs((await width(".sidebar")) - wide) <= 1,
      "the channel list's width is kept",
    );

    // Back as it was, for the scenarios after this one.
    await edge.dblclick();
    await A.evaluate(() => {
      for (const key of ["text", "messages", "column.side", "column.thread"])
        localStorage.removeItem(`nosilence.${key}`);
    });
    await A.reload();
    await settled(A);
    // Straight after a reload the list may not be drawn yet: 0 wide.
    await t.until(
      async () => Math.abs((await width(".sidebar")) - before) <= 1,
      "a double click gives the usual width back",
    );
  },
};
