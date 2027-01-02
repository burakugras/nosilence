// SPDX-License-Identifier: AGPL-3.0-only
// An action that fails is not a silent one (ADR 0216): the app says so, the
// screen goes back to what is true, and what was typed is kept.
import { APP, call, freshCommunity } from "../lib/api.mjs";
import { messageAction, say } from "../lib/ui.mjs";

const soon = { timeout: 8_000 };

export default {
  name: "failed actions",
  async run(t) {
    const { A, B } = t;
    const tag = Date.now().toString(36);
    const c = await freshCommunity(t.a, t.b, `E2E failed ${tag}`);
    const wrong = [];
    /** Each on its own: one that is wrong does not hide the next. */
    const check = async (what, run) => {
      try {
        await run();
      } catch (e) {
        wrong.push(`${what}: ${String(e.message).split("\n")[0]}`);
      }
    };
    /** Changes to `path` are answered with an error, until undone. */
    const failing = async (page, path, answer) => {
      const handler = (route) =>
        route.request().method() === "GET"
          ? route.continue()
          : answer
            ? answer(route)
            : route.fulfill({ status: 500, json: {} });
      await page.route(path, handler);
      return () => page.unroute(path, handler);
    };

    await A.goto(APP + t.channelUrl(c));
    const settings = A.getByRole("dialog", { name: c.name, exact: true });
    const section = async (name) => {
      if (!(await settings.isVisible())) {
        await A.locator(".community-header .community-name").click();
        await A.getByRole("dialog", { name: `${c.name} menu` })
          .getByRole("button", { name: "Community settings" })
          .click();
      }
      await settings.getByRole("button", { name, exact: true }).click();
    };

    await check("a new channel name that is not saved", async () => {
      await section("Channels");
      const undo = await failing(A, "**/api/channels/*");
      await settings
        .getByRole("button", { name: `Rename ${c.text.name}` })
        .last()
        .click();
      const field = settings.getByRole("textbox", {
        name: `Rename ${c.text.name}`,
      });
      await field.fill(`typed-${tag}`);
      await field.press("Enter");
      await settings.getByRole("alert").first().waitFor(soon);
      const kept = await field.inputValue({ timeout: 1_000 });
      if (kept !== `typed-${tag}`) throw new Error(`the field has ${kept}`);
      // Once it can be saved, Enter is enough.
      await undo();
      await field.press("Enter");
      await field.waitFor({ state: "detached", ...soon });
      await settings.getByText(`typed-${tag}`).first().waitFor(soon);
    });

    await check("a webhook's name that is not saved", async () => {
      await section("Webhooks");
      await settings
        .getByRole("textbox", { name: "Name", exact: true })
        .fill("CI");
      await settings.getByRole("button", { name: "Create webhook" }).click();
      await settings.getByRole("button", { name: "Rename CI" }).click(soon);
      const undo = await failing(A, "**/api/webhooks/*");
      const field = settings.getByRole("textbox", { name: "Rename CI" });
      await field.fill("Builds");
      await field.press("Enter");
      await settings.getByRole("alert").first().waitFor(soon);
      const kept = await field.inputValue({ timeout: 1_000 });
      await undo();
      if (kept !== "Builds") throw new Error(`the field has ${kept}`);
    });

    await check("a link that could not be copied", async () => {
      await section("Invites");
      await settings
        .getByRole("button", { name: "Create invite link" })
        .click();
      const copy = settings.getByRole("button", { name: "Copy link" });
      await copy.waitFor(soon);
      await A.evaluate(() => {
        navigator.clipboard.writeText = () =>
          Promise.reject(new DOMException("no", "NotAllowedError"));
      });
      await copy.click();
      await A.getByText("Could not copy").waitFor(soon);
      await A.screenshot({ path: `${t.results}/not-copied.png` });
    });

    await check("an offer that could not be withdrawn", async () => {
      await call(`/api/communities/${c.id}/ownership`, {
        method: "POST",
        cookie: t.a.cookie,
        body: { candidates: [t.b.user.id] },
      });
      await section("Ownership");
      const withdraw = settings.getByRole("button", { name: /^Withdraw/ });
      await withdraw.waitFor(soon);
      const undo = await failing(A, "**/api/communities/*/ownership");
      await withdraw.click();
      await settings.getByRole("alert").first().waitFor(soon);
      await undo();
      await withdraw.click();
      await withdraw.waitFor({ state: "detached", ...soon });
    });

    // B, on A's messages.
    await A.goto(APP + t.channelUrl(c));
    const id = await say(A, `react to this ${tag}`);
    await A.getByRole("button", { name: "Create a poll" }).click();
    const making = A.getByRole("dialog", { name: "Create a poll" });
    await making.getByLabel("Question").fill(`Which ${tag}`);
    await making.getByLabel("Option 1", { exact: true }).fill("Left");
    await making.getByLabel("Option 2", { exact: true }).fill("Right");
    await making.getByRole("button", { name: "Send poll" }).click();
    await B.goto(APP + t.channelUrl(c));
    const row = B.locator(`li[data-message-id="${id}"]`);
    const poll = B.locator(".poll", { hasText: `Which ${tag}` }).last();
    await poll.waitFor(soon);

    await check("two votes, neither counted", async () => {
      const undo = await failing(B, "**/api/messages/*/poll", async (route) => {
        // Slow enough for the second to be chosen before the first is refused.
        await new Promise((done) => setTimeout(done, 1_000));
        await route.fulfill({ status: 500, json: {} });
      });
      await poll.getByRole("radio", { name: /^Left/ }).click();
      await poll.getByRole("radio", { name: /^Right/ }).click();
      await B.getByRole("alert").first().waitFor(soon);
      // Each is asked a few times over before it is given up.
      await poll
        .locator("[role=radio][aria-checked=true], input:checked")
        .waitFor({ state: "detached", timeout: 20_000 });
      await undo();
    });

    const reaction = row.locator(".reaction");
    await check("a reaction whose answer is lost", async () => {
      // It arrives; only the answer does not.
      let lost = false;
      const undo = await failing(
        B,
        "**/api/messages/*/reactions/*",
        async (route) => {
          if (lost) return route.continue();
          lost = true;
          await route.fetch();
          await route.abort();
        },
      );
      await messageAction(row, "Add reaction");
      await B.getByRole("dialog", { name: "Add reaction" })
        .getByRole("button")
        .first()
        .click();
      await B.waitForTimeout(3_000);
      await undo();
      if (!(await reaction.count())) throw new Error("it is not shown");
    });

    await check("a reminder that could not be taken off", async () => {
      await call("/api/reminders", {
        method: "PUT",
        cookie: t.b.cookie,
        body: {
          kind: "channel",
          id,
          at: new Date(Date.now() + 3_600_000).toISOString(),
        },
      });
      await B.getByRole("button", { name: /^Inbox/ })
        .first()
        .click();
      const panel = B.getByRole("complementary", { name: "Inbox" });
      await panel
        .getByRole("button", { name: "Reminders", exact: true })
        .click();
      const item = panel
        .getByRole("region", { name: "Coming up" })
        .locator("li", { hasText: `react to this ${tag}` });
      await item.waitFor(soon);
      const undo = await failing(B, "**/api/reminders");
      await item.getByRole("button", { name: "Cancel reminder" }).click();
      await B.locator(".toast.error").waitFor(soon);
      await item.waitFor(soon);
      await undo();
    });

    await check("the encryption's code, not had at first", async () => {
      let tries = 0;
      await B.route("**/*.wasm*", (route) =>
        ++tries <= 3 ? route.abort() : route.continue(),
      );
      await B.reload();
      await B.locator(`li[data-message-id="${id}"]`)
        .getByText(`react to this ${tag}`)
        .waitFor({ timeout: 20_000 });
      await say(B, `from B ${tag}`);
      await B.unroute("**/*.wasm*");
      if (tries < 4) throw new Error(`asked for ${tries} times`);
    });

    await check("the emoji, not had for a while", async () => {
      await B.route("**/emojiData*", (route) => route.abort());
      await B.reload();
      await B.getByRole("button", { name: "Add emoji" }).first().click(soon);
      const again = B.getByRole("button", { name: "Try again" });
      await again.waitFor(soon);
      await B.unroute("**/emojiData*");
      await again.click();
      await B.getByRole("tablist", { name: "Emoji groups" }).waitFor(soon);
    });

    t.expect(
      wrong.length === 0,
      `each says so, and stays true${wrong.length ? `; wrong: ${wrong.join(" | ")}` : ""}`,
    );
  },
};
