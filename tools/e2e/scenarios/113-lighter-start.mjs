// SPDX-License-Identifier: AGPL-3.0-only
// The start fetches only what it shows (ADR 0187): the rest comes in a quiet
// moment, a part that does not come says so and opens at the next try, and a
// community's address brings its page along.
import { APP } from "../lib/api.mjs";

export default {
  name: "lighter start",
  async run(t) {
    const { A, B } = t;
    const code = [];
    A.on("request", (r) => {
      const file = /\/assets\/([A-Za-z]+)-[^/]*\.js$/.exec(r.url())?.[1];
      if (file) code.push(file);
    });

    // The settings' code is lost on the way, also when fetched ahead.
    const lost = (route) => route.abort();
    await A.route(/\/UserSettingsDialog-[^/]*\.js/, lost);
    await A.goto(APP + "/");
    const settings = A.locator(".sidebar").getByRole("button", {
      name: "Settings",
      exact: true,
    });
    await settings.waitFor();
    t.expect(
      !code.includes("chat") && !code.includes("FriendsPage"),
      `Home starts without the other pages (${code})`,
    );
    t.expect(
      code.filter((c) => ["en", "de", "tr", "ru"].includes(c)).join() === "en",
      "only the language in use is fetched",
    );
    await settings.click();
    await A.getByText("This part could not be shown").waitFor({
      timeout: 15_000,
    });
    const dialog = A.getByRole("dialog", { name: "Settings" });
    t.expect((await dialog.count()) === 0, "nothing half open is left");
    await A.unroute(/\/UserSettingsDialog-[^/]*\.js/, lost);
    await settings.click();
    await dialog.waitFor({ timeout: 10_000 });
    await A.keyboard.press("Escape");

    // The rest comes without a click.
    await t.until(
      () =>
        ["chat", "FriendsPage", "CommunitySettingsDialog"].every((f) =>
          code.includes(f),
        ),
      "the other pages are fetched in a quiet moment",
      20_000,
    );

    // Straight to a channel.
    await B.goto(APP + t.channelUrl(t.community));
    await B.getByRole("textbox", { name: /^Message / }).waitFor({
      timeout: 15_000,
    });
    t.expect(
      await B.locator("aside.members").first().isVisible(),
      "the members are there",
    );
  },
};
