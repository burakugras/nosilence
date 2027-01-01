// SPDX-License-Identifier: AGPL-3.0-only
// What was half done is not lost (ADR 0206): A goes to another channel while
// recording a voice message and finds it waiting on coming back; sent while
// the store is away it is there again, and sent once more it arrives once.
// Closing the page asks first while it waits.
import { APP, call, freshCommunity } from "../lib/api.mjs";

const players = (page) =>
  page.getByRole("list", { name: "Messages" }).first().locator(".voice-player");

export default {
  name: "not lost half way",
  async run(t) {
    const { A, B } = t;
    const own = await freshCommunity(t.a, t.b, "E2E half way");
    const made = [];
    for (const name of ["first", "second"]) {
      const { channel } = await call(`/api/communities/${own.id}/channels`, {
        method: "POST",
        cookie: t.a.cookie,
        body: { name, kind: "text" },
      });
      made.push(channel);
    }
    const [first] = made;
    await A.goto(`${APP}/c/${own.id}/${first.id}`);
    const go = (name) =>
      A.locator(".side-list").getByText(name, { exact: true }).first().click();

    await A.getByRole("button", { name: "Record a voice message" }).click();
    await A.getByRole("timer", { name: "Recording time" }).waitFor();
    await A.waitForTimeout(1600);
    await go("second");
    await A.getByRole("textbox", { name: "Message #second" }).waitFor();
    await go("first");
    const recording = A.getByRole("group", { name: "Your recording" });
    await recording.waitFor();
    t.expect(true, "a recording left half way waits in its channel");
    await A.screenshot({ path: `${t.results}/half-way-waiting.png` });

    // What the browser asks the page before it closes it.
    const asks = () =>
      A.evaluate(
        () =>
          !window.dispatchEvent(
            new Event("beforeunload", { cancelable: true }),
          ),
      );
    t.expect(await asks(), "closing the page asks while a voice message waits");

    // The store is away.
    const store = (url) => url.origin !== new URL(APP).origin;
    await A.route(store, (route) =>
      route.request().method() === "PUT" ? route.abort() : route.continue(),
    );
    await A.getByRole("button", { name: "Send", exact: true }).click();
    await A.locator(".composer-error").waitFor();
    await recording.waitFor();
    t.expect(true, "what could not be sent is there to send again");
    await A.screenshot({ path: `${t.results}/half-way-failed.png` });

    await A.unroute(store);
    await A.getByRole("button", { name: "Send", exact: true }).click();
    await A.getByRole("textbox", { name: "Message #first" }).waitFor();
    await B.goto(`${APP}/c/${own.id}/${first.id}`);
    await players(B).first().waitFor({ timeout: 15_000 });
    t.expect((await players(B).count()) === 1, "it arrives once");
    t.expect(!(await asks()), "nothing waits any more: the page may close");
  },
};
