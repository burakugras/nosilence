// SPDX-License-Identifier: AGPL-3.0-only
// A voice channel's chat (ADR 0037): any member opens it from the voice
// channel's line, joined or not; it counts unread like a text channel, and
// joining the call leaves the open chat where it is.
import { APP, freshCommunity } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "voice-chat",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(t.a, t.b, `E2E vchat ${Date.now().toString(36)}`);
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const sideA = A.getByRole("navigation", { name: `${c.name} channels` });
    const sideB = B.getByRole("navigation", { name: `${c.name} channels` });

    // A opens General's chat without joining the call, and writes in it.
    await sideA.getByRole("link", { name: /^General chat/ }).click();
    await A.getByRole("textbox", { name: "Message General chat" }).waitFor({ timeout: 10_000 });
    t.expect(
      (await sideA.getByRole("link", { name: /^General chat/ }).getAttribute("aria-current")) ===
        "page" && (await sideA.getByRole("button", { name: /^Join General/ }).count()) === 1,
      "A reads the chat, not in the call",
    );
    const text = `in the call ${Date.now().toString(36)}`;
    await say(A, text);

    // B, in #general: General's chat counts one unread.
    const chatB = sideB.getByRole("link", { name: /^General chat, 1 unread/ });
    await chatB.waitFor({ timeout: 10_000 });
    t.expect(
      (await sideB.getByRole("link", { name: /^#general/ }).getAttribute("aria-label")) ===
        "#general",
      "#general has nothing new",
    );

    // B opens it: the message is there and the count goes.
    await chatB.click();
    await B.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: text })
      .waitFor({ timeout: 10_000 });
    await sideB.getByRole("link", { name: "General chat" }).waitFor({ timeout: 10_000 });

    // B joins the call: the chat stays open; B answers in it.
    await sideB.getByRole("button", { name: /^Join General/ }).click();
    await sideB
      .getByRole("button", { name: "General, connected" })
      .waitFor({ timeout: 20_000 });
    t.expect(
      (await B.getByRole("textbox", { name: "Message General chat" }).count()) === 1,
      "joining leaves the chat open",
    );
    const answer = `answer ${Date.now().toString(36)}`;
    await say(B, answer);
    await A.getByRole("list", { name: "Messages" })
      .locator("li", { hasText: answer })
      .waitFor({ timeout: 10_000 });

    // Leave the call for the next scenarios.
    await B.getByRole("button", { name: "Leave call" }).click();
  },
};
