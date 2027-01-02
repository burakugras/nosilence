// SPDX-License-Identifier: AGPL-3.0-only
// An app left open shows what one just opened would (ADR 0215): a person's new
// name, an edited or deleted message, its quotes and previews, the thread under
// it, what is unread, and a friend whose account is gone.
import {
  APP,
  befriend,
  call,
  freshAccount,
  freshCommunity,
  loginKey,
} from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";

export default {
  name: "an open app stays true",
  async run(t) {
    const tag = Date.now().toString(36);
    const c = await freshCommunity(t.a, t.b, `E2E true ${tag}`);
    // Someone to rename and to delete, who is no one else's.
    const x = await freshAccount("x");
    const X = await signedInPage(t.B.context().browser(), x, []);
    const as = (who, method, path, body) =>
      call(path, {
        method,
        cookie: who.cookie,
        ...(body ? { body } : {}),
      });
    await befriend(x, t.b);
    const invite = await as(t.a, "POST", `/api/communities/${c.id}/invites`, {});
    await as(x, "POST", "/api/invites/accept", {
      token: new URL(invite.url).searchParams.get("token"),
    });
    const dm = (
      await as(x, "POST", "/api/conversations", { user_id: t.b.user.id })
    ).conversation.id;

    await X.goto(APP + t.channelUrl(c));
    await X.getByRole("textbox", { name: /^Message / }).waitFor();
    /** Sent or edited by the one to be renamed, sealed as the app does. */
    const write = (text, options = {}) =>
      X.evaluate(
        async ([community, channel, text, options]) => {
          const s = await import("/e2e/sealedMessages.js");
          const api = s.channelApi(community, channel);
          return options.edit
            ? void (await api.edit(options.edit, text))
            : (await api.send(channel, text, options)).id;
        },
        [c.id, c.text.id, text, options],
      );
    const reply = (root, text) =>
      X.evaluate(
        async ([community, channel, root, text]) => {
          const s = await import("/e2e/sealedMessages.js");
          await s.threadApi(community, channel, root).send(channel, text, {});
        },
        [c.id, c.text.id, root, text],
      );

    const first = await write(`first ${tag}`);
    await write(`answer ${tag}`, { reply_to: first });
    await reply(first, `in the thread ${tag}`);
    await X.evaluate(
      async ([dm, text]) => {
        const s = await import("/e2e/sealedMessages.js");
        await s.conversationMessages(dm).send(dm, text, {});
      },
      [dm, `direct ${tag}`],
    );

    // Open all along, in tabs of B's.
    const open = async (path) => {
      const page = await t.B.context().newPage();
      await page.goto(APP + path);
      return page;
    };
    const channel = await open(t.channelUrl(c));
    const talk = await open(`/messages/${dm}`);
    const [lobby, home] = await Promise.all([open(`/c/${c.id}`), open("/")]);
    await channel.getByText(`answer ${tag}`).waitFor({ timeout: 20_000 });
    await channel.getByRole("button", { name: /1 reply/ }).waitFor();
    await talk.getByText(`direct ${tag}`).waitFor({ timeout: 20_000 });
    await lobby.getByText(`answer ${tag}`).waitFor({ timeout: 20_000 });
    await home.getByText("Where you left off").first().waitFor();

    const within = { timeout: 10_000 };
    const nameNow = `Renamed ${tag}`;
    await as(x, "PUT", "/api/me/display_name", { display_name: nameNow });
    for (const [page, where] of [
      [channel, "channel"],
      [talk, "conversation"],
      [lobby, "lobby"],
      [home, "Home"],
    ]) {
      await page.locator("main").getByText(nameNow).first().waitFor(within);
      t.expect(true, `a new name is on the open ${where}`);
    }

    await write(`better ${tag}`, { edit: first });
    await channel.getByText(`better ${tag}`).nth(1).waitFor(within);
    t.expect(
      (await channel.getByText(`first ${tag}`).count()) === 0,
      "an edited message is quoted with its new words",
    );
    t.expect(
      await channel.getByRole("button", { name: /1 reply/ }).isVisible(),
      "and its thread is still under it",
    );

    const last = await write(`newest ${tag}`);
    await lobby.getByText(`newest ${tag}`).waitFor(within);
    await write(`newer still ${tag}`, { edit: last });
    await lobby.getByText(`newer still ${tag}`).waitFor(within);
    t.expect(true, "an edited message is what the lobby previews");
    await as(x, "DELETE", `/api/messages/${last}`);
    await lobby.getByText(`answer ${tag}`).waitFor(within);
    t.expect(
      (await lobby.getByText(`newer still ${tag}`).count()) === 0,
      "a deleted one is not",
    );

    // Its thread stays; its words go, from the quote as well.
    await as(x, "DELETE", `/api/messages/${first}`);
    await channel.getByText(`better ${tag}`).first().waitFor({
      state: "detached",
      ...within,
    });
    t.expect(
      (await channel.getByText(`better ${tag}`).count()) === 0,
      "no reply keeps the words of a deleted message",
    );

    // The account goes, and its messages with it.
    const { key_salt } = await call("/api/session/salt", {
      method: "POST",
      body: { email: x.email },
    });
    await as(x, "DELETE", "/api/account", {
      confirm_email: x.email,
      password: loginKey(x.password, key_salt),
      delete_messages: true,
    });
    await talk
      .getByText(`direct ${tag}`)
      .waitFor({ state: "detached", ...within });
    for (const [page, where] of [
      [talk, "conversation"],
      [home, "Home"],
    ]) {
      const name = page.getByText(nameNow).first();
      await name.waitFor({ state: "detached", ...within });
      t.expect(true, `a deleted account leaves the open ${where}`);
    }
    for (const page of [channel, talk, lobby, home]) await page.close();
    await X.context().close();
  },
};
