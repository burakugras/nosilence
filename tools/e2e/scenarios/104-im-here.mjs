// SPDX-License-Identifier: AGPL-3.0-only
// "I'm here" (ADR 0178): said in the lobby, seen by the others there and at
// the channel list, kept while the user is elsewhere in the app and after the
// connection drops; two go to an empty room together, the second by a card.
import { APP } from "../lib/api.mjs";
import { axeViolations, setLook } from "../lib/a11y.mjs";

export default {
  name: "i'm here",
  async run(t) {
    const { A } = t;
    // A page of its own: its connection stays in this scenario's hands.
    const B = await t.B.context().newPage();
    const c = t.community;
    const strip = (page) => page.locator(".lobby-ready");
    const button = (page, name) =>
      strip(page).getByRole("button", { name, exact: true });
    const calm = (page) =>
      strip(page).getByText("Up for a talk?").waitFor({ timeout: 10_000 });
    for (const page of [A, B])
      await page.setViewportSize({ width: 1440, height: 900 });
    await A.goto(APP + t.channelUrl());
    // B's connection, to cut later: going offline leaves an open one alone.
    const lines = [];
    await B.routeWebSocket(/\/socket\/websocket/, (ws) => {
      const server = ws.connectToServer();
      lines.push({ ws, server });
    });
    await B.goto(`${APP}/c/${c.id}`);
    await calm(B);

    // B says it: A sees it from a channel, then in the lobby.
    await button(B, "I'm here").click();
    await strip(B).getByText("You're here, waiting").waitFor();
    await strip(B)
      .getByText(/It ends by itself at \d\d:\d\d\./)
      .waitFor();
    await A.locator(".lobby-ready-count").waitFor({ timeout: 10_000 });
    await A.locator(".lobby-entry").click();
    await strip(A)
      .getByRole("heading", { name: / is up for a talk$/ })
      .waitFor();

    // Taken back, and said again.
    await button(B, "Never mind").click();
    await calm(A);
    t.expect(
      (await A.locator(".lobby-ready-count").count()) === 0,
      "nobody is counted at the lobby's row",
    );
    await button(B, "I'm here").click();
    await strip(A)
      .getByRole("heading", { name: / is up for a talk$/ })
      .waitFor();

    // B goes elsewhere in the app, and loses the connection.
    await B.locator('.sidebar a[href="/"]').first().click();
    await B.locator('.sidebar a[href="/friends"]').first().click();
    await B.waitForURL(/\/friends$/);
    const before = lines.length;
    t.expect(before > 0, "B's connection goes through the test");
    for (const { ws, server } of lines) {
      await server.close();
      await ws.close();
    }
    await calm(A);
    await strip(A)
      .getByRole("heading", { name: / is up for a talk$/ })
      .waitFor({ timeout: 20_000 });
    t.expect(lines.length > before, "B connected again");

    // A too: B hears of it where they are.
    await button(A, "I'm here").click();
    const card = B.locator(".ready-card");
    await card.getByText(/ is up for a talk too$/).waitFor();
    await strip(A)
      .getByText(/ is empty\. Go in together\?$/)
      .waitFor();
    for (const [width, theme] of [
      [1440, "light"],
      [1440, "dark"],
      [390, "light"],
    ]) {
      for (const page of [A, B]) {
        await page.setViewportSize({ width, height: 900 });
        await setLook(page, theme);
      }
      const wide = await A.locator(".main-scroll").evaluate(
        (m) => m.scrollWidth - m.clientWidth,
      );
      t.expect(wide <= 0, `nothing sticks out at ${width}px (${wide})`);
      const bad = [
        ...(await axeViolations(A, ".lobby-ready")),
        ...(await axeViolations(B, ".ready-card")),
      ];
      t.expect(bad.length === 0, `accessible at ${width}px, ${theme}: ${bad}`);
      await A.screenshot({ path: `${t.results}/here-${width}-${theme}.png` });
      await B.screenshot({ path: `${t.results}/card-${width}-${theme}.png` });
    }
    for (const page of [A, B]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await setLook(page, "light");
    }

    // Together: A goes in, B is called there and joins from the card.
    await button(A, "Go together").click();
    const connected = (page) =>
      page
        .getByRole("button", { name: /^Voice connected:/ })
        .waitFor({ timeout: 20_000 });
    await connected(A);
    await card.getByText(/ calls you over$/).waitFor({ timeout: 10_000 });
    await strip(A).getByRole("button", { name: "Called" }).waitFor();
    await card.getByRole("button", { name: "Join", exact: true }).click();
    await connected(B);
    await card.waitFor({ state: "detached" });
    await t.until(
      async () => (await A.locator(".lobby-seat").count()) === 2,
      "both sit in the band",
      10_000,
    );
    await strip(A)
      .getByText(/^You are in /)
      .waitFor();
    t.expect(
      (await A.locator(".lobby-ready-count").count()) === 0,
      "in a room, nobody waits any more",
    );
    await B.close();
  },
};
