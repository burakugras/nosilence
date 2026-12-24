// SPDX-License-Identifier: AGPL-3.0-only
// The start of a channel (ADR 0074): what it is and that it is encrypted,
// above its first message; a smaller one in a voice room's chat; on the room's
// own page the right column shows the members, its people being round the
// table; the rail's community list stops on a row's edge.
import { APP } from "../lib/api.mjs";
import { say } from "../lib/ui.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "beginnings",
  async run(t) {
    const { A, B } = t;
    await A.goto(APP + t.channelUrl());
    const start = A.locator(".conversation-start");
    await start.waitFor({ timeout: 10_000 });
    t.expect(
      (await start.getByRole("heading").textContent()).startsWith(
        "Welcome to #",
      ) &&
        (await start.textContent()).includes("end-to-end encrypted") &&
        (await start.getByRole("button", { name: "Invite people" }).count()) ===
          1,
      "an empty channel starts with its welcome and, for the owner, Invite people",
    );
    await say(A, `first words ${Date.now()}`);
    await A.goto(APP + t.channelUrl());
    const list = A.getByRole("list", { name: "Messages" });
    await list.waitFor({ timeout: 10_000 });
    t.expect(
      (await list.locator("li").first().getAttribute("class")) ===
        "messages-start",
      "with messages, the welcome stays above the first one",
    );
    // A member sees no Invite people.
    await B.goto(APP + t.channelUrl());
    await B.locator(".conversation-start").waitFor({ timeout: 10_000 });
    t.expect(
      (await B.locator(".conversation-start").getByRole("button").count()) ===
        0,
      "a member is not offered to invite",
    );

    // In a call, on the room's page: a small start, the members first.
    await joinVoice(t, A);
    await joinVoice(t, B);
    await A.locator(".side-list")
      .getByRole("link", { name: / chat/ })
      .first()
      .click();
    const small = A.locator(".conversation-start.compact");
    await small.waitFor({ timeout: 10_000 });
    t.expect(
      (await small.getByRole("heading").textContent()).endsWith("'s chat"),
      "a voice room's chat has a smaller start",
    );
    const tabs = A.getByRole("complementary", { name: "Members" });
    // The column may have been hidden by an earlier choice.
    if (!(await tabs.isVisible()))
      await A.getByRole("button", { name: "Show or hide members" }).click();
    await t.until(
      async () =>
        (await tabs
          .getByRole("tab", { name: "Members" })
          .getAttribute("aria-selected")) === "true",
      "on the room's page the right column shows the members",
      5000,
    );
    // Elsewhere in the community, the call's people come first as before
    // (moving inside the app: a reload would leave the call).
    await A.locator(".side-list")
      .getByRole("link", { name: /^#general/ })
      .first()
      .click();
    await t.until(
      async () =>
        (await A.getByRole("complementary", { name: "Members" })
          .getByRole("tab", { name: "Members" })
          .getAttribute("aria-selected")) === "false",
      "on another page the call's tab comes first",
      5000,
    );

    // The rail: the open community's row starts on a row's edge.
    const edge = await A.locator(".community-nav-list").evaluate((box) => {
      const el = box.querySelector('[aria-current="page"]');
      const stride = el.offsetHeight + parseFloat(getComputedStyle(box).rowGap);
      return Math.round(box.scrollTop) % stride;
    });
    t.expect(edge === 0, `no community row shows cut (offset ${edge})`);
  },
};
