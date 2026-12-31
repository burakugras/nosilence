// SPDX-License-Identifier: AGPL-3.0-only
// A community of thousands: its lists draw the people near what is seen, and
// more as the user gets there, by wheel or by keys (ADR 0201).
import { APP } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { settled } from "../lib/ui.mjs";

const PEOPLE = 3000;

export default {
  name: "large community",
  async run(t) {
    const errors = [];
    const P = await signedInPage(t.A.context().browser(), t.a, errors);
    const id = t.channelUrl().match(/[0-9a-f-]{36}/)[0];
    await P.route(new RegExp(`/api/communities/${id}/members$`), async (r) => {
      const response = await r.fetch();
      const json = await response.json();
      for (let i = 0; i < PEOPLE; i++)
        json.members.push({
          ...json.members[0],
          user_id: crypto.randomUUID(),
          display_name: `Person ${i}`,
          username: `person${i}`,
          role: "member",
        });
      await r.fulfill({ response, json });
    });
    await P.goto(APP + t.channelUrl());
    const column = P.locator("aside.members");
    const people = column.locator("button.member");
    await column.getByText("Person 20", { exact: true }).waitFor();
    await settled(P);
    const first = await people.count();
    t.expect(first <= 200, `a part of the people is drawn (${first})`);
    t.expect(
      /\b3\D?00\d\b/.test(await column.innerText()),
      "the count is of everyone",
    );

    await column.hover();
    const far = column.getByText("Person 300", { exact: true });
    for (let i = 0; i < 60 && !(await far.count()); i++) {
      await P.mouse.wheel(0, 1500);
      await P.waitForTimeout(50);
    }
    t.expect((await far.count()) === 1, "the wheel brings more");

    // By keys: the end moves on as it is reached.
    await people.first().focus();
    const before = await people.count();
    await P.keyboard.press("End");
    await P.waitForFunction(
      (n) =>
        document.querySelectorAll("aside.members button.member").length > n,
      before,
    );
    await P.keyboard.press("ArrowDown");
    const focused = await P.evaluate(() => {
      const all = [...document.querySelectorAll("aside.members button.member")];
      return all.indexOf(document.activeElement);
    });
    t.expect(focused === before, `the keys go past the old end (${focused})`);
    t.expect(errors.length === 0, `no page errors (${errors})`);
    await P.context().close();
  },
};
