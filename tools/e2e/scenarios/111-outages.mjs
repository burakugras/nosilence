// SPDX-License-Identifier: AGPL-3.0-only
// The voice server or the file store away (ADR 0186). Both are cut for these
// pages only, so other scenarios can run beside it: a call says that it is
// reconnecting and has its sound afterwards; a picture comes by itself.
import { APP } from "../lib/api.mjs";
import { png } from "../lib/png.mjs";
import { heard, joinVoice } from "../lib/voice.mjs";

const STORE = "**/nosilence-attachments/**";

export default {
  name: "outages",
  async run(t) {
    const { A, B } = t;

    // The file store.
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(t.community));
    const box = A.getByRole("textbox", { name: /^Message / });
    await A.route(STORE, (route) => route.abort());
    await B.route(STORE, (route) => route.abort());
    await A.locator(
      ".composer-area input[type=file]:not([accept])",
    ).setInputFiles([
      {
        name: "map.png",
        mimeType: "image/png",
        buffer: png(120, 80, (x, y) => [x, y, 90]),
      },
    ]);
    await box.fill("the way there");
    await box.press("Enter");
    await A.getByText("Could not send the message.").waitFor();
    t.expect(
      (await box.innerText()).includes("the way there") ||
        (await box.inputValue().catch(() => "")) === "the way there",
      "what was not sent stays in the box",
    );
    await A.unroute(STORE);
    await box.press("Enter");
    const failed = B.getByText("Could not open", { exact: true });
    await failed.waitFor({ timeout: 15_000 });
    await B.unroute(STORE);
    await B.getByRole("img", { name: "map.webp" }).waitFor({ timeout: 15_000 });
    t.expect((await failed.count()) === 0, "B's picture came by itself");

    // The voice server: its connection drops, and none is made for a while.
    let away = false;
    const lines = [];
    await A.routeWebSocket(/\/rtc(\/|\?|$)/, (ws) => {
      if (away) return void ws.close();
      ws.connectToServer();
      lines.push(ws);
    });
    await joinVoice(t, A);
    await joinVoice(t, B);
    await t.until(async () => (await heard(B)) > 0.02, "B hears A", 15_000);
    away = true;
    for (const ws of lines) await ws.close();
    await A.getByRole("button", { name: /^Reconnecting…:/ }).waitFor({
      timeout: 15_000,
    });
    away = false;
    await A.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 30_000,
    });
    await t.until(
      async () => (await heard(B)) > 0.02,
      "B hears A again",
      20_000,
    );
    await t.until(
      async () => (await heard(A)) > 0.02,
      "A hears B again",
      20_000,
    );
  },
};
