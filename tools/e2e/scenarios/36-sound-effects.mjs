// SPDX-License-Identifier: AGPL-3.0-only
// Sound effects (ADR 0052): A and B are in a voice channel; A opens the grid
// in the voice panel and plays "Ta-da". It goes as an encrypted data message
// (data encryption on), and B sees 🎉 on A's card. The grid waits a moment
// before the next one. The owner turns effects off for the community: B's
// button goes, during the call.
import { settled } from "../lib/ui.mjs";
import { call } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

const cards = (page) => page.getByRole("list", { name: "In the call" });
const setEffects = (t, on) =>
  call(`/api/communities/${t.community.id}`, {
    method: "PATCH",
    cookie: t.a.cookie,
    body: { sound_effects: on },
  });

export default {
  name: "sound effects",
  async run(t) {
    const { A, B } = t;
    await setEffects(t, true);
    await joinVoice(t, A);
    await joinVoice(t, B);
    await cards(B).getByText("E2E A").waitFor({ timeout: 15_000 });

    t.expect(
      await A.evaluate(
        () =>
          window.__nosilenceRoom?.engine?.e2eeManager
            ?.isDataChannelEncryptionEnabled === true,
      ),
      "data messages in the call are encrypted",
    );

    const button = A.getByRole("button", { name: "Sound effects" });
    await button.click();
    const grid = A.getByRole("dialog", { name: "Sound effects" });
    await grid.getByRole("button", { name: /Ta-da/ }).waitFor();
    await settled(A); // the panel's fade
    await A.screenshot({ path: `${t.results}/sounds-grid.png` });
    await grid.getByRole("button", { name: /Ta-da/ }).click();
    // At once: what follows can take longer than the wait.
    await grid
      .getByRole("button", { name: /Ding/ })
      .and(A.locator(":disabled"))
      .waitFor({ timeout: 2_000 });
    t.expect(true, "the grid waits before the next one");

    await cards(B)
      .getByRole("img", { name: "E2E A played 🎉" })
      .waitFor({ timeout: 10_000 });
    t.expect(true, "B sees the effect on A's card");
    await settled(B); // the emoji's pop
    await B.screenshot({ path: `${t.results}/sounds-card-B.png` });
    await grid
      .getByRole("button", { name: /Ding/ })
      .and(A.locator(":enabled"))
      .waitFor({ timeout: 5_000 });
    t.expect(true, "and opens again after a few seconds");
    await A.emulateMedia({ colorScheme: "dark" });
    await A.screenshot({ path: `${t.results}/sounds-grid-dark.png` });
    await A.emulateMedia({ colorScheme: null });
    await A.keyboard.press("Escape");

    // The owner turns them off: B's button goes while the call goes on.
    await B.getByRole("button", { name: "Sound effects" }).waitFor();
    await setEffects(t, false);
    await B.getByRole("button", { name: "Sound effects" }).waitFor({
      state: "detached",
      timeout: 10_000,
    });
    t.expect(true, "turned off for the community, the button goes");

    await setEffects(t, true);
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
  },
};
