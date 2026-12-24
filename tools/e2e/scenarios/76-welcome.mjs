// SPDX-License-Identifier: AGPL-3.0-only
// The welcome screen (ADR 0125): A makes a gaming community (its template
// drafts a welcome and rules); B joins and sees the welcome screen. Closed,
// B reads but the composer asks for the rules; accepted, B picks channels
// (the skipped one is muted) and can write.
import { APP, call, madeCommunities } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "welcome",
  async run(t) {
    const { B } = t;
    const name = `E2E welcome ${Date.now().toString(36)}`;
    const { community } = await call("/api/communities", {
      method: "POST",
      cookie: t.a.cookie,
      body: { name, template: "gaming" },
    });
    madeCommunities.push({ id: community.id, cookie: t.a.cookie });
    const invite = await call(`/api/communities/${community.id}/invites`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {},
    });
    await call("/api/invites/accept", {
      method: "POST",
      cookie: t.b.cookie,
      body: { token: new URL(invite.url).searchParams.get("token") },
    });
    const { channels } = await call(`/api/communities/${community.id}`, {
      cookie: t.a.cookie,
    });
    const general = channels.find((c) => c.name === "general");
    const clips = channels.find((c) => c.name === "clips-and-screenshots");

    await B.goto(`${APP}/c/${community.id}/${general.id}`);
    const dialog = B.getByRole("dialog", { name: `Welcome to ${name}` });
    await dialog.waitFor({ timeout: 10_000 });
    const rules = await dialog.locator(".welcome-rules li").allTextContents();
    t.expect(
      rules.length === 3,
      `the template's rules are shown (${rules.length})`,
    );

    // Closed: reading only, the composer says why.
    await B.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    const note = B.locator(".composer-closed");
    await note
      .getByText("Accept the rules of this community to write here.")
      .waitFor();
    t.expect(
      (await B.locator("form.composer").count()) === 0,
      "no composer before the rules",
    );

    await note.getByRole("button", { name: "Read the rules" }).click();
    await dialog.getByRole("button", { name: "I have read the rules" }).click();
    await dialog
      .getByRole("checkbox", { name: "clips-and-screenshots" })
      .uncheck();
    await dialog.getByRole("button", { name: "Done" }).click();
    await dialog.waitFor({ state: "detached" });

    await B.locator("form.composer").waitFor({ timeout: 10_000 });
    await say(B, `glad to be here ${Date.now().toString(36)}`);
    const settings = await call("/api/notification-settings", {
      cookie: t.b.cookie,
    });
    const list = settings.settings ?? settings;
    t.expect(
      list.some((s) => s.id === clips.id && s.level === "none") &&
        !list.some((s) => s.id === general.id),
      "the skipped channel is muted, the others are not",
    );

    // Not shown again.
    await B.reload();
    await B.locator("form.composer").waitFor({ timeout: 10_000 });
    t.expect(
      (await B.getByRole("dialog", { name: `Welcome to ${name}` }).count()) ===
        0,
      "once through, no welcome again",
    );
  },
};
