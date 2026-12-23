// SPDX-License-Identifier: AGPL-3.0-only
// Scheduled messages (ADR 0121): A writes a message and schedules it from
// the send button's menu; it waits above the composer, where A edits it and
// sends it now, and B sees it. Another, due a few seconds ahead, goes by
// itself (the server looks every 15 s).
import { APP, call, freshCommunity } from "../lib/api.mjs";

export default {
  name: "scheduled",
  async run(t) {
    const { A, B } = t;
    const c = await freshCommunity(
      t.a,
      t.b,
      `E2E scheduled ${Date.now().toString(36)}`,
    );
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));
    const tag = Date.now().toString(36);
    const messages = (p) => p.getByRole("list", { name: "Messages" });

    // Written, then scheduled for an hour from now.
    const composer = A.getByRole("textbox", { name: /^Message / });
    await composer.fill(`game night at nine ${tag}`);
    await A.getByRole("button", { name: "Schedule message" }).click();
    const menu = A.getByRole("dialog", { name: "Schedule message" });
    await menu.getByRole("button", { name: /^In 1 hour/ }).click();
    await A.getByText(/^Message scheduled to send /).waitFor({
      timeout: 10_000,
    });
    t.expect((await composer.inputValue()) === "", "the composer is cleared");

    // Waiting above the composer, not in the channel.
    const toggle = A.getByRole("button", { name: "1 scheduled message" });
    await toggle.waitFor({ timeout: 10_000 });
    await toggle.click();
    const list = A.getByRole("list", { name: "Scheduled messages" });
    await list.getByText(`game night at nine ${tag}`).waitFor();
    t.expect(
      (await messages(B).getByText(`game night at nine ${tag}`).count()) === 0,
      "B does not see it yet",
    );

    // Edited, then sent now: B sees the new words.
    await list.getByRole("button", { name: "Edit" }).click();
    await list
      .getByLabel("Edit scheduled message")
      .fill(`game night at ten ${tag}`);
    await list.getByRole("button", { name: "Save" }).click();
    await list
      .getByText(`game night at ten ${tag}`)
      .waitFor({ timeout: 10_000 });
    await list.getByRole("button", { name: "Send now" }).click();
    await messages(B)
      .locator("li", { hasText: `game night at ten ${tag}` })
      .waitFor({ timeout: 10_000 });
    await toggle.waitFor({ state: "detached", timeout: 10_000 });

    // Another, moved to a few seconds ahead: it goes by itself.
    await composer.fill(`doors open ${tag}`);
    await A.getByRole("button", { name: "Schedule message" }).click();
    await menu.getByRole("button", { name: /^In 20 minutes/ }).click();
    await toggle.waitFor({ timeout: 10_000 });
    const { scheduled } = await call("/api/scheduled", { cookie: t.a.cookie });
    const mine = scheduled.find((s) => s.channel_id === c.text.id);
    await call(`/api/scheduled/${mine.id}`, {
      method: "PATCH",
      cookie: t.a.cookie,
      body: { send_at: new Date(Date.now() + 2_000).toISOString() },
    });
    await messages(B)
      .locator("li", { hasText: `doors open ${tag}` })
      .waitFor({ timeout: 40_000 });
    await toggle.waitFor({ state: "detached", timeout: 10_000 });
  },
};
