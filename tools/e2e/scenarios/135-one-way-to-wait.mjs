// SPDX-License-Identifier: AGPL-3.0-only
// What did not come says so the same way everywhere and comes by itself or
// with a click; a poll marks the field that is wrong; sliders are the theme's;
// a whole username fits where a friend is added (ADR 0210).
import { APP, freshCommunity } from "../lib/api.mjs";
import { setLook } from "../lib/a11y.mjs";
import { settled } from "../lib/ui.mjs";

const PARTS = [
  ["Members and roles", "members"],
  ["Emoji", "emoji"],
  ["Stickers", "stickers"],
  ["Sounds", "sounds"],
  ["Invites", "invites"],
  ["Webhooks", "webhooks"],
  ["Bans", "bans"],
  ["Statistics", "stats"],
];

export default {
  name: "one way to wait",
  async run(t) {
    const P = t.A;
    await P.setViewportSize({ width: 1280, height: 800 });
    const c = await freshCommunity(t.a, t.b, "Waiting");

    // Only what these pages list is out of reach.
    const lists =
      /\/api\/.*\/(members|emoji|stickers|sounds|invites|webhooks|bans|stats)(\?|$)|\/api\/(saved|inbox)(\?|$)/;
    let down = true;
    await P.route(lists, (route) =>
      down && route.request().method() === "GET"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: "{}",
          })
        : route.fallback(),
    );
    await P.goto(APP + t.channelUrl(c));
    await P.locator(".community-header .community-name").click();
    await P.getByRole("button", { name: "Community settings" }).click();
    const dialog = P.getByRole("dialog");
    const open = (part) =>
      dialog
        .locator("nav")
        .getByRole("button", { name: part, exact: true })
        .click();
    const sorry = (within) => within.getByText("This could not be loaded");
    for (const [part] of PARTS) {
      await open(part);
      await sorry(dialog).waitFor();
      t.expect(
        (await dialog.locator(".skeleton").count()) === 0,
        `${part}: still waiting after it did not come`,
      );
      t.expect(
        (await dialog.getByText(/Server error|\(500\)/).count()) === 0,
        `${part}: shows the server's number`,
      );
    }
    down = false;
    for (const [part] of PARTS) {
      await open(part);
      await sorry(dialog).waitFor({ state: "hidden", timeout: 10_000 });
    }
    // The list is really here: an owner and a member.
    await open("Members and roles");
    await dialog.getByText("Members (2)").waitFor();
    await P.keyboard.press("Escape");

    // A panel, and its button.
    down = true;
    await P.goto(APP + t.channelUrl(c));
    await P.getByRole("button", { name: "Saved messages" }).click();
    const saved = P.getByRole("complementary", { name: "Saved messages" });
    await sorry(saved).waitFor();
    down = false;
    await saved.getByRole("button", { name: "Try again" }).click();
    await sorry(saved).waitFor({ state: "hidden" });
    await saved.getByText("Nothing saved yet.").waitFor();

    // A poll with one option: the empty one is marked and has the focus.
    await P.getByRole("button", { name: "Create a poll" }).click();
    await dialog.getByLabel("Question").fill("Which?");
    await dialog.getByLabel("Option 1", { exact: true }).fill("This");
    await dialog.getByRole("button", { name: "Send poll" }).click();
    const second = dialog.getByLabel("Option 2", { exact: true });
    await dialog.locator("input[aria-invalid=true]").waitFor();
    t.expect(
      await second.evaluate(
        (el) =>
          el === document.activeElement &&
          el.getAttribute("aria-invalid") === "true",
      ),
      "the empty option is not the one marked",
    );
    await second.fill("That");
    t.expect(
      (await dialog.locator("[aria-invalid=true]").count()) === 0,
      "the mark stays after typing",
    );
    await P.keyboard.press("Escape");

    // A slider: the accent up to the knob, the theme's edge after it.
    await P.getByRole("button", { name: "Settings", exact: true }).click();
    await open("Notifications");
    const slider = dialog.getByRole("slider").first();
    for (const theme of ["light", "dark"]) {
      await setLook(P, theme, "violet");
      await settled(P);
      const [line, accent, edge, own] = await slider.evaluate((el) => {
        const probe = document.createElement("i");
        document.querySelector("[role=dialog]").append(probe);
        const colour = (name) => {
          probe.style.color = `var(${name})`;
          return getComputedStyle(probe).color;
        };
        const found = [colour("--accent"), colour("--border-strong")];
        probe.remove();
        const style = getComputedStyle(el);
        return [style.backgroundImage, ...found, style.appearance === "none"];
      });
      t.expect(
        own && line.includes(accent) && line.includes(edge),
        `${theme}: the slider is drawn with ${line}`,
      );
    }
    await P.keyboard.press("Escape");

    // A username of 30 characters, whole, with the friend shown beside.
    await P.goto(APP + "/friends");
    await P.getByRole("button", { name: /Add a friend/ }).click();
    const name = P.getByLabel("Add a friend by username");
    await name.fill("somebody_with_quite_a_long_nam");
    await settled(P);
    const over = await name.evaluate((el) => el.scrollWidth - el.clientWidth);
    t.expect(over <= 0, `the username is cut by ${over} px`);
  },
};
