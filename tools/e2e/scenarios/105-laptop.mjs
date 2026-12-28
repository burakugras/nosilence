// SPDX-License-Identifier: AGPL-3.0-only
// What a trial on a laptop found (ADR 0179): the quick invite after its link
// was revoked, the events dialog over a list that scrolls, a message box that
// stays small, an edit left by a click, and in a room: the stage's controls
// under the pointer, full screen closed without closing the video, room for
// the chat, what is on shown in the room's line, and the Together button.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { fakeYouTube } from "../lib/fakeYouTube.mjs";
import { messageAction, say } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

const box = (locator) =>
  locator.evaluate((e) => {
    const { left, right, top, bottom, width, height } =
      e.getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  });
const seen = (locator) =>
  locator.evaluate((e) => Number(getComputedStyle(e).opacity) > 0.9);

export default {
  name: "laptop",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, "Laptop");
    for (const p of [A, B]) {
      await fakeYouTube(p);
      await p.setViewportSize({ width: 1366, height: 641 });
    }
    const shot = (page, name) =>
      page.screenshot({ path: `${t.results}/laptop-${name}.png` });
    await A.goto(APP + t.channelUrl(c));
    const field = A.locator(".composer textarea");
    await field.waitFor();
    t.expect(
      await A.evaluate(() =>
        document.documentElement.hasAttribute("data-laptop"),
      ),
      "a small screen is known as a laptop's",
    );

    // The message box: one line, then three at most.
    const composer = A.locator(".composer");
    const empty = (await box(composer)).height;
    t.expect(empty <= 48, `the empty message box is low: ${empty}`);
    await field.fill("a long message ".repeat(80));
    const full = (await box(composer)).height;
    t.expect(full <= 110, `a long message leaves the page its room: ${full}`);
    await shot(A, "composer");
    await field.fill("");

    // The quick invite: the same link again, a new one once it was revoked.
    const link = async () => {
      await A.getByRole("button", { name: "Laptop", exact: true })
        .first()
        .click();
      await A.getByRole("dialog", { name: /menu$/ })
        .getByRole("button", { name: "Invite people" })
        .click();
      const input = A.getByRole("dialog").getByRole("textbox", {
        name: "Invite link",
      });
      await t.until(
        async () => (await input.inputValue()) !== "",
        "a link is there",
      );
      const url = await input.inputValue();
      await A.keyboard.press("Escape");
      await input.waitFor({ state: "detached" });
      return url;
    };
    const first = await link();
    t.expect((await link()) === first, "the link made before is shown again");
    const { invites } = await call(`/api/communities/${c.id}/invites`, {
      cookie: t.a.cookie,
    });
    for (const i of invites)
      await call(`/api/invites/${i.id}`, {
        method: "DELETE",
        cookie: t.a.cookie,
      });
    const second = await link();
    t.expect(second !== first, "a revoked link is not shown again");
    const { community } = await call("/api/invites/preview", {
      method: "POST",
      body: { token: new URL(second).searchParams.get("token") },
      cookie: t.b.cookie,
    });
    t.expect(community.name === "Laptop", "the new link works");

    // The events dialog is whole although its button is in a list that fades.
    await joinVoice(t, A, c);
    await joinVoice(t, B, c);
    const side = A.locator(".side-list").first();
    await t.until(
      async () => !!(await side.getAttribute("data-more")),
      "the side list scrolls",
    );
    await side.getByRole("button", { name: /^Events/ }).click();
    const events = A.getByRole("dialog", { name: "Events" });
    await events.waitFor();
    t.expect(
      await events.evaluate((e) => {
        for (let p = e.parentElement; p; p = p.parentElement)
          if (getComputedStyle(p).maskImage !== "none") return false;
        return true;
      }),
      "nothing around the events dialog cuts it off",
    );
    await shot(A, "events");
    await A.keyboard.press("Escape");

    // An edit: Escape from anywhere, a click elsewhere keeps what was written.
    await A.goto(APP + t.channelUrl(c));
    await say(A, "first words");
    const row = A.locator(".messages li", { hasText: "first words" }).last();
    const edit = A.getByRole("textbox", { name: "Edit message" });
    await messageAction(row, "Edit");
    await edit.waitFor();
    await A.evaluate(() => document.activeElement.blur());
    await A.keyboard.press("Escape");
    await edit.waitFor({ state: "detached" });
    await messageAction(row, "Edit");
    await edit.fill("other words");
    await A.locator(".main-header h1").first().click();
    await edit.waitFor({ state: "detached" });
    await row.getByText("first words").waitFor();
    await messageAction(row, "Edit");
    t.expect(
      (await edit.inputValue()) === "other words",
      "what was changed is there again",
    );
    await edit.press("Escape");
    await edit.waitFor({ state: "detached" });

    // A video together, on the room's own page. (The page was loaded again.)
    A.setDefaultTimeout(10_000);
    B.setDefaultTimeout(10_000);
    for (const p of [A, B]) {
      await joinVoice(t, p, c);
      await p.locator(".voice-chat").first().click();
      await p.locator(".room-scene").waitFor();
    }
    await say(A, "said in the room");
    await B.getByText("said in the room").waitFor();
    const together = A.getByRole("button", {
      name: "Together: a video or the whiteboard",
    });
    await together.click();
    await A.getByRole("textbox", { name: /YouTube link/ }).fill(
      "https://youtu.be/dQw4w9WgXcQ",
    );
    await A.getByRole("button", { name: "Play", exact: true }).click();
    for (const p of [A, B]) {
      await p.locator(".stream-slot .stream-view").waitFor({ timeout: 10_000 });
      const open = p.getByRole("button", { name: "Open YouTube" });
      if (await open.isVisible()) await open.click();
      await p.locator("iframe.watch-youtube").waitFor();
    }
    // The controls come with the pointer, beside YouTube's player.
    const bar = B.locator(".stream-view-header");
    await B.mouse.move(700, 620);
    await t.until(
      async () => !(await seen(bar)),
      "no controls without the pointer",
    );
    await B.locator(".stream-view").hover({ position: { x: 200, y: 60 } });
    await t.until(() => seen(bar), "the controls come with the pointer");
    const player = await box(B.locator("iframe.watch-youtube"));
    t.expect(
      (await box(bar)).left >= player.right - 1,
      "the player is not covered",
    );
    await shot(B, "video-viewer");
    // The chat keeps two messages in sight.
    const chat = await box(B.locator(".messages-wrap").first());
    t.expect(chat.height >= 90, `the chat keeps its room: ${chat.height}`);
    t.expect(
      (await box(B.locator(".composer").first())).bottom <= 641,
      "the message box is in the window",
    );
    await A.locator(".stream-view").hover({ position: { x: 200, y: 60 } });
    await shot(A, "video-host");
    t.expect(
      (await A.locator(".stream-view")
        .getByRole("button", { name: "Full screen" })
        .count()) === 0,
      "the host has YouTube's own full screen button only",
    );

    // Full screen, closed: the video is still there.
    await B.locator(".stream-view").hover({ position: { x: 200, y: 60 } });
    await B.getByRole("button", { name: "Full screen" }).click();
    const leave = B.getByRole("button", { name: "Leave full screen" });
    await leave.waitFor();
    await t.until(
      async () => !(await seen(bar)),
      "in full screen the controls go",
      6000,
    );
    await B.mouse.move(700, 5);
    await t.until(() => seen(bar), "and come at the upper edge");
    await shot(B, "full-screen");
    await leave.click();
    await leave.waitFor({ state: "detached" });
    await B.locator(".stream-slot iframe.watch-youtube").waitFor();

    // Hidden, it is in the room's line, folded or not; the button shows it too.
    await B.getByRole("button", { name: "Hide the video" }).last().click();
    await B.locator("iframe.watch-youtube").waitFor({ state: "detached" });
    const line = B.locator(".room-now");
    await line
      .getByRole("button", { name: "Open the video played together" })
      .waitFor();
    await B.getByRole("button", { name: "Hide the room" }).click();
    await shot(B, "room-line");
    await line
      .getByRole("button", { name: "Open the video played together" })
      .click();
    await B.locator("iframe.watch-youtube").waitFor();
    await line.waitFor({ state: "detached" });

    // The host stops it from the Together button.
    await together.click();
    await A.getByRole("button", { name: "Stop the video for everyone" })
      .last()
      .click();
    await A.locator(".stream-view").waitFor({ state: "detached" });
    await B.locator(".stream-view").waitFor({
      state: "detached",
      timeout: 10_000,
    });

    // A screen shared while the room is folded away.
    await A.locator(".room-scene")
      .getByRole("button", { name: "Share screen" })
      .click();
    const watch = line.getByRole("button", { name: /^Live: watch / });
    await watch.waitFor({ timeout: 15_000 });
    await shot(B, "room-line-screen");
    await watch.click();
    await B.locator(".stream-view video").waitFor({ timeout: 15_000 });
    await B.locator(".stream-view").hover({ position: { x: 200, y: 60 } });
    await B.waitForTimeout(400);
    await shot(B, "screen-large");
    await B.locator(".side-list").getByText("Lobby", { exact: true }).click();
    await B.locator(".stage-float .stream-view").hover();
    await B.waitForTimeout(400);
    await shot(B, "screen-small");
    const small = await box(B.locator(".stage-float"));
    t.expect(
      (await box(B.locator(".stage-float .stream-view-header"))).bottom <=
        small.top + 2,
      "the small window's bar is above the picture",
    );
    // The volume at its end.
    await B.locator("button.voice-person").first().click();
    await B.locator(".person-volume input").fill("200");
    const slider = B.locator(".person-volume input");
    t.expect(
      await slider.evaluate((e) => getComputedStyle(e).paddingRight === "0px"),
      "the slider reaches its end at 200 %",
    );
    await B.waitForTimeout(300);
    await shot(B, "volume");
  },
};
