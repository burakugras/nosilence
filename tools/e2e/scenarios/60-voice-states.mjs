// SPDX-License-Identifier: AGPL-3.0-only
// In a call (ADR 0082): someone's microphone or sound off shows to the others
// in the channel list; "Voice connected" and the connected channel open the
// room from anywhere.
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "voice states",
  async run(t) {
    const { A, B, expect } = t;
    const room = `/c/${t.community.id}/${t.community.voice.id}`;
    const path = (page) => new URL(page.url()).pathname;
    await joinVoice(t, A, t.community);
    await joinVoice(t, B, t.community);

    // "Voice connected" takes B to the room, without leaving the call.
    await B.getByRole("button", { name: /^Voice connected:/ }).click();
    await t.until(() => path(B) === room, "the panel opens the room");
    const controls = B.getByRole("group", { name: "Call controls" });

    // B's microphone off, then the sound: A sees it next to B.
    const bLine = A.getByRole("list", { name: `In ${t.community.voice.name}` })
      .getByRole("listitem")
      .filter({ hasText: t.b.user.display_name });
    await controls.getByRole("button", { name: "Mute" }).click();
    await bLine
      .getByRole("img", { name: "Microphone off" })
      .waitFor({ timeout: 10_000 });
    await controls.getByRole("button", { name: "Deafen" }).click();
    await bLine.getByRole("img", { name: "Sound off" }).waitFor({ timeout: 10_000 });
    expect(true, "the others see the microphone and the sound off");
    await controls.getByRole("button", { name: "Deafen" }).click();
    await controls.getByRole("button", { name: "Mute" }).click();
    await t.until(
      async () => (await bLine.getByRole("img", { name: /off$/ }).count()) === 0,
      "back on: the icons go",
    );

    // A, on a text channel: the connected voice channel opens the room.
    await A.locator(".side-list").getByRole("link", { name: /^#general/ }).click();
    await A.locator(".side-list")
      .getByRole("button", { name: /, connected\. Open the room$/ })
      .click();
    await t.until(() => path(A) === room, "the connected channel opens the room");

    for (const page of [A, B])
      await page.getByRole("button", { name: "Leave call" }).first().click();
  },
};
