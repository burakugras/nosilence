// SPDX-License-Identifier: AGPL-3.0-only
// The phone layout (ADR 0164): tabs, lists and pages one at a time, the arrow
// back, a finger held on a message or a channel, the one-line message box, the
// call above the tabs; a narrow window on a computer has none of it.
import { axeViolations, setLook } from "../lib/a11y.mjs";
import { APP } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say, settled } from "../lib/ui.mjs";

export default {
  name: "phone",
  async run(t) {
    const errors = [];
    const P = await signedInPage(
      t.A.context().browser(),
      t.a,
      errors,
      undefined,
      {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        permissions: [
          "microphone",
          "camera",
          "clipboard-read",
          "clipboard-write",
        ],
      },
    );
    try {
      await onPhone(t, P);
    } finally {
      await P.context().close();
    }
    t.expect(errors.length === 0, `no page errors: ${errors.join("; ")}`);

    // As narrow, with a mouse: the drawer, as before.
    const size = t.A.viewportSize();
    // Not on what the scenario before left open: it may be gone by now.
    await t.A.goto(APP + t.channelUrl());
    await t.A.setViewportSize({ width: 390, height: 844 });
    await t.A.getByRole("button", { name: "Channels", exact: true })
      .first()
      .waitFor();
    t.expect(
      (await t.A.locator(".phone-dock").count()) === 0,
      "no tabs with a mouse",
    );
    await t.A.setViewportSize(size);
  },
};

async function onPhone(t, P) {
  const { B } = t;
  const cdp = await P.context().newCDPSession(P);
  const button = (name) => P.getByRole("button", { name, exact: true });
  const tab = (name) =>
    P.getByRole("navigation", { name: "Main places" }).getByRole("link", {
      name: new RegExp(`^${name}`),
    });
  const at = () => new URL(P.url()).pathname + new URL(P.url()).search;
  const hold = async (row) => {
    await settled(P);
    const b = await row.boundingBox();
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: b.x + 70, y: b.y + b.height / 2 }],
    });
    await P.waitForTimeout(600);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  };
  const good = async (what) => {
    await settled(P);
    const over = await P.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    t.expect(over <= 0, `${what}: nothing is wider than the screen (${over})`);
    for (const theme of ["light", "dark"]) {
      await setLook(P, theme, "violet");
      const found = await axeViolations(P);
      t.expect(found.length === 0, `${what}, ${theme}: ${found.join("; ")}`);
    }
  };

  // The tabs, each with its own page.
  await tab("Home").tap();
  await P.getByRole("link", { name: "Friends" }).waitFor();
  t.expect(at() === "/?view=list", `Home's list: ${at()}`);
  await good("Home's list");
  await tab("Inbox").tap();
  await P.getByRole("complementary", { name: "Inbox" }).waitFor();
  await good("the inbox");
  await tab("You").tap();
  await P.locator(".you-row", { hasText: "Settings" }).waitFor();
  await good("You");

  // A community, its channel, and the arrow back.
  await tab("Communities").tap();
  const channel = P.locator(".sidebar a.side-item", { hasText: "general" });
  await channel.first().waitFor();
  await good("the channels");
  const list = at();
  t.expect(list.endsWith("?view=list"), `the community's list: ${list}`);
  await hold(P.locator(".channel-entry").first());
  await P.getByRole("dialog", { name: /otification/ }).waitFor();
  t.expect(at() === list, "a held channel does not open");
  await P.keyboard.press("Escape");
  await channel.first().tap();
  const box = P.locator(".composer textarea");
  await box.waitFor();
  t.expect(
    (await P.locator(".phone-tabs").count()) === 0,
    "an open chat has no tabs",
  );

  // One line; Enter is a new line, the button sends.
  const line = await P.locator(".composer").boundingBox();
  t.expect(line.height <= 56, `the message box is one line: ${line.height}`);
  t.expect(
    (await P.locator(".mic-button").isVisible()) &&
      !(await button("Send").isVisible()),
    "the microphone while there is no text",
  );
  const text = `from a phone ${Date.now()}`;
  await box.fill(text);
  await box.press("Enter");
  await box.pressSequentially("second line");
  t.expect(
    (await box.inputValue()) === `${text}\nsecond line`,
    "Enter is a new line",
  );
  t.expect(
    !(await P.locator(".mic-button").isVisible()),
    "Send takes the microphone's place",
  );
  t.expect(
    (await P.locator(".composer").boundingBox()).height > line.height + 10,
    "the message box grows with its lines",
  );
  await button("Send").tap();
  const row = P.locator("li[data-message-id]", { hasText: text });
  await row.waitFor();
  await good("a channel");

  // Held: named actions, a reaction, the text copied.
  const sheet = P.getByRole("dialog", { name: "Message options" });
  await hold(row);
  await sheet.getByRole("button", { name: "Reply" }).waitFor();
  await good("a message's options");
  await P.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await hold(row);
  await sheet.getByRole("button", { name: "Copy the text" }).tap();
  await t.until(
    async () =>
      (await P.evaluate(() => navigator.clipboard.readText())).replace(
        /\r\n/g,
        "\n",
      ) === `${text}\nsecond line`,
    "the text is copied",
  );
  await hold(row);
  await sheet.locator(".quick-reactions button").first().tap();
  await row.locator(".reaction").first().waitFor();
  t.expect((await sheet.count()) === 0, "a reaction closes the options");

  // A thread is a page with an arrow of its own.
  await hold(row);
  await sheet.getByRole("button", { name: /thread/i }).tap();
  const thread = P.locator(".thread-panel");
  await thread.waitFor();
  // The only arrow there: the channel under it is out of reach.
  await button("Back").tap();
  await thread.waitFor({ state: "detached" });

  // Behind "More" and "+": the same buttons, with their names.
  await button("More").tap();
  await good("More");
  await button("Show or hide members").tap();
  await P.locator(".members").waitFor();
  await button("Back").tap();
  await P.locator(".members").waitFor({ state: "hidden" });
  await button("Add to the message").tap();
  for (const name of ["Add files", "Create a poll", "Send a GIF"])
    t.expect(await button(name).isVisible(), `"+" has ${name}`);
  await button("Create a poll").tap();
  await P.getByRole("dialog", { name: "Create a poll" }).waitFor();
  await P.keyboard.press("Escape");

  // On its side, and the narrowest phones.
  for (const size of [
    { width: 844, height: 390 },
    { width: 320, height: 640 },
  ]) {
    await P.setViewportSize(size);
    await good(`a channel at ${size.width} px`);
  }
  await P.setViewportSize({ width: 390, height: 844 });

  // Back to the list it was opened from: the history is no longer for it.
  await button("Back").tap();
  await t.until(() => at() === list, "back at the channels");
  // Straight to a channel, as from a notification: the arrow has no loop.
  const url = await channel.first().getAttribute("href");
  await P.goto(`${APP}${url}`);
  await button("Back").tap();
  await t.until(() => at() === list, "the list without having been there");

  // Unread, told on the tab.
  await tab("You").tap();
  await B.goto(APP + t.channelUrl());
  await say(B, "are you there?");
  await P.getByRole("navigation", { name: "Main places" })
    .getByRole("link", { name: /^Communities.*(new|unread)/ })
    .waitFor({ timeout: 15_000 });

  // A call goes along as one line, and is left from there.
  await tab("Communities").tap();
  await P.locator(".voice-line .side-item").first().tap();
  const call = P.getByRole("region", { name: "Call", exact: true });
  await call.getByText("Voice connected").waitFor({ timeout: 20_000 });
  // The name in the list under it comes in softly.
  await P.locator(".voice-person").first().waitFor();
  await good("the call above the tabs");
  await call.getByRole("button", { name: "Mute" }).tap();
  await call.locator(".icon-button.off").waitFor();
  await call.locator(".phone-call-place").tap();
  await P.locator(".room-control-row").waitFor();
  t.expect((await call.count()) === 0, "its own page has its controls");
  await good("the call's page");
  await button("Back").tap();
  await call.getByRole("button").last().tap();
  await call.waitFor({ state: "detached" });
}
