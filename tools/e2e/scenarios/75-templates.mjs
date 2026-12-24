// SPDX-License-Identifier: AGPL-3.0-only
// Community templates (ADR 0124): A types a name in "Create or join", picks
// "Gaming group" with the arrow key, and the new community starts with its
// text channels and squads of five.
import { APP, call, madeCommunities } from "../lib/api.mjs";

export default {
  name: "templates",
  async run(t) {
    const { A } = t;
    const name = `E2E squad ${Date.now() % 100000}`;
    await A.goto(`${APP}/`);
    await A.getByRole("navigation", { name: "Communities" })
      .getByRole("button", { name: "Create or join a community" })
      .click();
    const dialog = A.getByRole("dialog", {
      name: "Create or join a community",
    });
    await dialog.getByRole("textbox").fill(name);
    const group = dialog.getByRole("radiogroup", { name: "Start from" });
    await group.waitFor({ timeout: 5_000 });
    const checked = () =>
      group.getByRole("radio", { checked: true }).textContent();
    t.expect(
      (await checked()).startsWith("Blank"),
      "a new community starts blank unless chosen",
    );
    await A.keyboard.press("ArrowDown");
    t.expect(
      (await checked()).startsWith("Gaming group"),
      "the arrow key picks the next template",
    );
    await A.keyboard.press("Enter");
    await A.waitForURL(/\/c\/[0-9a-f-]{36}$/, { timeout: 10_000 });
    const id = new URL(A.url()).pathname.split("/")[2];
    madeCommunities.push({ id, cookie: t.a.cookie });

    const shown = await call(`/api/communities/${id}`, { cookie: t.a.cookie });
    const names = shown.channels
      .sort((x, y) => x.position - y.position)
      .map((c) => `${c.kind}:${c.name}:${c.capacity ?? ""}`);
    t.expect(
      JSON.stringify(names) ===
        JSON.stringify([
          "text:general:",
          "text:looking-for-group:",
          "text:clips-and-screenshots:",
          `voice:Game room:${names[3]?.split(":")[2]}`,
          "voice:Squad 1:5",
          "voice:Squad 2:5",
        ]),
      `the gaming layout (${names})`,
    );
    await A.getByRole("link", { name: /looking-for-group/ })
      .first()
      .waitFor({ timeout: 10_000 });
  },
};
