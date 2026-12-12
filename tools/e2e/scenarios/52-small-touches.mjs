// SPDX-License-Identifier: AGPL-3.0-only
// Small touches (ADR 0073): a pressed button sinks a little; a side panel
// slides in; a new page fades in; a grouped message's time shows on hover
// and by keyboard. With reduced motion, nothing moves.
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";

const scaleOf = (loc) => loc.evaluate((e) => getComputedStyle(e).scale);
const animationOf = (loc) =>
  loc.evaluate((e) => getComputedStyle(e).animationName);

export default {
  name: "small touches",
  async run(t) {
    const { A } = t;
    await A.emulateMedia({ reducedMotion: "no-preference" });
    await A.goto(APP + t.channelUrl());
    // Two messages in a row: the second is grouped under the first.
    const stamp = Date.now();
    await say(A, `touch one ${stamp}`);
    const id = await say(A, `@${t.b.user.username} touch two ${stamp}`);
    await A.goto(APP + t.channelUrl());
    const list = A.getByRole("list", { name: "Messages" });
    await list.waitFor({ timeout: 10_000 });
    t.expect(
      (await animationOf(list)) === "page-in",
      "the channel's messages fade in",
    );

    // A pressed button sinks; released, it is back.
    const toggle = A.getByRole("button", { name: "Show or hide members" });
    const box = await toggle.boundingBox();
    await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await A.mouse.down();
    await t.until(
      async () => (await scaleOf(toggle)) === "0.95",
      "a pressed button sinks a little",
      2000,
    );
    await A.mouse.up();
    await t.until(
      async () => ["none", "1"].includes(await scaleOf(toggle)),
      "and comes back when released",
      2000,
    );
    // The members column was hidden by that click; showing it slides it in.
    const members = A.getByRole("complementary", { name: "Members" });
    if (!(await members.isVisible())) await toggle.click();
    await members.waitFor({ timeout: 5000 });
    t.expect(
      (await animationOf(members)) === "panel-in",
      "the members column slides in",
    );

    // The grouped message's time hides until hovered or reached by keyboard.
    const second = list.locator(`li[data-message-id="${id}"]`);
    const time = second.locator(".gutter time");
    const shown = () => time.evaluate((e) => getComputedStyle(e).visibility);
    await A.mouse.move(0, 0);
    t.expect((await shown()) === "hidden", "a grouped message's time hides");
    // Reached with the keys, as a person does: a click's focus does not
    // count (ADR 0076). A key pressed on it tells the browser so.
    await second.locator("button.mention").focus();
    await A.keyboard.press("Shift");
    await t.until(
      async () => (await shown()) === "visible",
      "and shows when the message is reached by keyboard",
      2000,
    );

    // Reduced motion: no press, no slide, no fade.
    await A.emulateMedia({ reducedMotion: "reduce" });
    await A.goto(APP + t.channelUrl());
    await list.waitFor({ timeout: 10_000 });
    const tb = await toggle.boundingBox();
    await A.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await A.mouse.down();
    t.expect(
      (await scaleOf(toggle)) !== "0.95" &&
        (await animationOf(list)) === "none",
      "with reduced motion nothing moves",
    );
    await A.mouse.up();
    // That press was a click: the members column is shown again for others.
    if (!(await members.isVisible())) await toggle.click();
    await A.emulateMedia({ reducedMotion: "no-preference" });
  },
};
