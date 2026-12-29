// SPDX-License-Identifier: AGPL-3.0-only
// The start (ADR 0188): someone signed in sees the app's own frame, not the
// sign-in page, and what stands there stays where it is; the chosen theme is
// there before the app's code; signing out forgets it.
import { APP } from "../lib/api.mjs";

export default {
  name: "start frame",
  async run(t) {
    const { A } = t;
    const held = async (pattern, look) => {
      let go;
      const gate = new Promise((r) => (go = r));
      const hold = async (route) => {
        await gate;
        await route.continue().catch(() => {});
      };
      await A.route(pattern, hold);
      await A.goto(APP + "/", { waitUntil: "commit" });
      await look();
      go();
      await A.unroute(pattern, hold);
    };
    const places = () =>
      A.evaluate(() =>
        [".brand-logo", ".sidebar", ".main", ".main-header", ".user-panel"].map(
          (s) => {
            const r = document.querySelector(s).getBoundingClientRect();
            return [s, r.x, r.y, r.width, r.height].map((v) =>
              typeof v === "number" ? Math.round(v) : v,
            );
          },
        ),
      );

    await A.goto(APP + "/");
    await A.locator(".catch-up-welcome").waitFor();
    let before;
    await held("**/api/me", async () => {
      await A.locator(".start-frame").waitFor();
      t.expect(
        (await A.locator(".auth-page").count()) === 0,
        "no sign-in page for someone signed in",
      );
      before = await places();
      await A.getByText("Connecting…").waitFor({ timeout: 5_000 });
    });
    await A.locator(".catch-up-welcome").waitFor();
    const after = await places();
    t.expect(
      JSON.stringify(before) === JSON.stringify(after),
      `the frame stays where it was (${JSON.stringify(before)} / ${JSON.stringify(after)})`,
    );

    // The members' column is there from the start, and slides only when asked for.
    const slides = () =>
      A.locator(".app-layout > .members").evaluate(
        (e) => getComputedStyle(e).animationName,
      );
    await A.goto(APP + t.channelUrl(t.community));
    await A.getByRole("textbox", { name: /^Message / }).waitFor();
    t.expect((await slides()) === "none", "the members do not slide in");
    const toggle = A.locator(".main-header").getByRole("button", {
      name: /members/i,
    });
    await toggle.click();
    await A.locator(".app-layout > .members").waitFor({ state: "detached" });
    await toggle.click();
    t.expect((await slides()) === "panel-in", "opened by hand they do");

    for (const theme of ["light", "dark"]) {
      await A.evaluate(
        (v) => localStorage.setItem("nosilence.theme", v),
        theme,
      );
      await held(/\/assets\/start-[^/]*\.js/, () =>
        t.until(
          () =>
            A.evaluate(() => document.documentElement?.dataset.theme).then(
              (v) => v === theme,
              () => false,
            ),
          `${theme} is there before the app's code`,
        ),
      );
      await A.locator(".catch-up-welcome").waitFor();
    }

    await A.evaluate(() => localStorage.removeItem("nosilence.theme"));
    // The session ends elsewhere: the frame gives way, and is not shown again.
    const cookies = await A.context().cookies();
    await A.context().clearCookies();
    await A.goto(APP + "/");
    await A.getByRole("heading", { name: "Sign in" }).waitFor();
    t.expect(
      (await A.evaluate(() => localStorage.getItem("nosilence.signed-in"))) ===
        null,
      "the device forgets that someone was signed in",
    );
    await A.context().addCookies(cookies);
    await A.goto(APP + "/");
    await A.locator(".catch-up-welcome").waitFor();
  },
};
