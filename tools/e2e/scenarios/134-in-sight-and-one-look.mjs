// SPDX-License-Identifier: AGPL-3.0-only
// What is being edited is in sight, tick boxes and the message box look like
// the rest of the app, a place without a message says so, and the user's own
// name has room (ADR 0209).
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { messageAction, say, settled } from "../lib/ui.mjs";

const TONES = ["violet", "ocean", "matcha", "peach", "graphite"];

export default {
  name: "in sight and one look",
  async run(t) {
    const P = t.A;
    await P.setViewportSize({ width: 1280, height: 620 });
    const c = await freshCommunity(t.a, t.b, "In sight");

    // Been there, and nothing written yet.
    await P.goto(APP + t.channelUrl(c));
    await P.getByRole("textbox", { name: /^Message / }).waitFor();
    await P.goto(APP + "/");
    // What earlier scenarios left unread is shown instead of where one was.
    await P.locator(".catch-up-card").first().waitFor();
    const all = P.getByRole("button", { name: "Mark all read" });
    if (await all.isVisible()) await all.click();
    await P.locator(".catch-up-card", { hasText: "In sight" })
      .getByText("No messages yet.")
      .waitFor();

    // The last message, edited: the box and the line under it are in sight,
    // when it opens and after it grew.
    await P.goto(APP + t.channelUrl(c));
    for (const n of [1, 2, 3]) await say(P, `line ${n}\na\nb\nc\nd`);
    const last = P.locator("li[data-message-id]", { hasText: "line 3" }).last();
    await messageAction(last, "Edit message");
    const shown = () =>
      P.evaluate(() => {
        const box = document.querySelector(".edit-box").getBoundingClientRect();
        const list = document
          .querySelector(".edit-box")
          .closest("ol, ul")
          .getBoundingClientRect();
        return Math.round(box.bottom - list.bottom);
      });
    await settled(P);
    t.expect(
      (await shown()) <= 0,
      `the edit box ends ${await shown()} px past`,
    );
    await P.keyboard.press("End");
    for (let i = 0; i < 4; i++) await P.keyboard.press("Shift+Enter");
    await settled(P);
    t.expect((await shown()) <= 0, `once grown, ${await shown()} px past`);
    await P.keyboard.press("Escape");

    // The message box's frame has the accent, whatever the community's colour.
    await P.getByRole("textbox", { name: /^Message / }).click();
    await settled(P);
    const frame = await P.locator(".composer")
      .first()
      .evaluate((el) => {
        const probe = document.createElement("i");
        probe.style.color = "var(--accent)";
        el.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return [getComputedStyle(el).borderTopColor, accent];
      });
    t.expect(frame[0] === frame[1], `the frame is ${frame.join(", not ")}`);

    // Tick boxes: empty they have the theme's ground, ticked the accent.
    await P.getByRole("button", { name: "Create a poll" }).click();
    const tick = P.getByRole("dialog").getByRole("checkbox");
    const bad = [];
    for (const theme of ["light", "dark"])
      for (const tone of TONES) {
        await setLook(P, theme, tone);
        for (const on of [false, true]) {
          await tick.setChecked(on);
          await settled(P);
          const ok = await tick.evaluate((el, on) => {
            const probe = document.createElement("i");
            probe.style.background = on ? "var(--accent)" : "var(--bg-main)";
            document.querySelector("[role=dialog]").append(probe);
            const want = getComputedStyle(probe).backgroundColor;
            probe.remove();
            const now = getComputedStyle(el);
            return now.appearance === "none" && now.backgroundColor === want;
          }, on);
          if (!ok) bad.push(`${theme} ${tone} ${on ? "ticked" : "empty"}`);
        }
        for (const v of await axeViolations(P, "[role=dialog]"))
          bad.push(`${theme} ${tone}: ${JSON.stringify(v)}`);
      }
    await setLook(P, "light", "violet");
    t.expect(bad.length === 0, `tick boxes: ${bad.join("; ")}`);

    // A poll's line: no dot in sight before what begins a line.
    await P.getByLabel("Question").fill("Which one?");
    await P.getByLabel("Option 1").fill("This");
    await P.getByLabel("Option 2").fill("That");
    await tick.setChecked(false);
    await P.getByRole("button", { name: "Send poll" }).click();
    await P.locator(".poll-footer").last().waitFor();
    const said = (await P.locator(".poll-footer").last().innerText()).trim();
    t.expect(!said.includes("·"), `dots are drawn, not said: ${said}`);

    // A first and a last name fit beside the three buttons.
    const was = t.a.user.display_name;
    const named = (display_name) =>
      call("/api/me/display_name", {
        method: "PUT",
        body: { display_name },
        cookie: t.a.cookie,
      });
    try {
      await named("Deniz Yıldız");
      await P.reload();
      const name = P.locator(".user-panel .who strong");
      await name.filter({ hasText: "Deniz" }).waitFor();
      // Measured once the page has its styles and its letters.
      await P.waitForFunction(
        () => document.querySelector(".user-panel strong").clientWidth > 0,
      );
      await P.evaluate(() => document.fonts.ready);
      await settled(P);
      const cut = await name.evaluate((e) => e.scrollWidth - e.clientWidth);
      t.expect(cut <= 0, `the name is ${cut} px too long`);
    } finally {
      await named(was);
    }

    await P.reload();
  },
};
