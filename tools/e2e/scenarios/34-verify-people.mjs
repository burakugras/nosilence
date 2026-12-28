// SPDX-License-Identifier: AGPL-3.0-only
// Verifying people in a call (ADR 0050, part 2): A and B are in a voice
// channel; A verifies B from B's card, B accepts, both see the same emoji
// and say they match. A shield shows beside each. Then B starts over with a
// new identity and rejoins: A sees a yellow warning, and the call goes on.
import { confirmIn } from "../lib/confirm.mjs";
import { APP, call } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

/** A and B verified no one: a run that failed half way may have left records. */
async function forgetEachOther(t) {
  for (const [who, other] of [
    [t.a, t.b],
    [t.b, t.a],
  ])
    await call(`/api/me/verifications/${other.user.id}`, {
      method: "DELETE",
      cookie: who.cookie,
    });
}

/** Runs `step` with the Settings dialog open at Call identity. */
async function withCallIdentity(page, step) {
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("button", { name: "Call identity" }).click();
  await step(settings);
  await page.keyboard.press("Escape");
}

/** Starts over with a new identity and waits until the server has its key. */
async function startOver(page, settings) {
  const before = await page.evaluate(() =>
    fetch("/api/me/identity").then((r) => r.json()),
  );
  await settings.getByText("Lost your other devices?").click();
  await settings
    .getByRole("button", { name: "Start over with a new identity" })
    .click();
  await confirmIn(page, "Start over");
  await page.waitForFunction(
    (old) =>
      fetch("/api/me/identity")
        .then((r) => r.json())
        .then((now) => JSON.stringify(now) !== old),
    JSON.stringify(before),
    { timeout: 10_000, polling: 250 },
  );
  await settings
    .getByText("This device is confirmed.")
    .waitFor({ timeout: 10_000 });
}

/** A device a run that failed half way left unconfirmed starts over. */
async function confirmed(page) {
  await withCallIdentity(page, async (settings) => {
    const ok = settings.getByText("This device is confirmed.");
    await settings
      .getByText(/This device/)
      .first()
      .waitFor({ timeout: 10_000 });
    if (!(await ok.isVisible())) await startOver(page, settings);
  });
}

const cards = (page) => page.getByRole("list", { name: "In the call" });

export default {
  name: "verify people",
  async run(t) {
    const { A, B } = t;
    await forgetEachOther(t);
    // Not on whatever the scenario before left open.
    for (const page of [A, B]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(APP + "/");
    }
    await confirmed(A);
    await confirmed(B);
    await joinVoice(t, A);
    await joinVoice(t, B);
    await cards(A).getByText("E2E B").waitFor({ timeout: 15_000 });

    // A opens B's card and asks.
    await cards(A).getByRole("button", { name: /E2E B/ }).click();
    await A.getByRole("button", { name: "Verify E2E B" }).click();
    const asked = B.getByRole("dialog", { name: "Verify E2E A" });
    await asked.getByRole("button", { name: "Go on" }).click();
    const onA = A.getByRole("dialog", { name: "Verify E2E B" });
    await onA.getByRole("list").waitFor({ timeout: 15_000 });
    await asked.getByRole("list").waitFor({ timeout: 15_000 });
    const emoji = await onA.getByRole("list").getAttribute("aria-label");
    t.expect(
      emoji === (await asked.getByRole("list").getAttribute("aria-label")),
      `A and B see the same emoji (${emoji})`,
    );
    await A.screenshot({ path: `${t.results}/verify-A-compare.png` });

    await onA.getByRole("button", { name: "They match" }).click();
    await asked.getByRole("button", { name: "They match" }).click();
    await onA.getByText("E2E B verified you too.").waitFor({ timeout: 10_000 });
    await onA.getByRole("button", { name: "Done" }).click();
    await asked.getByRole("button", { name: "Done" }).click();

    await cards(A)
      .getByRole("img", { name: "E2E B is verified" })
      .waitFor({ timeout: 10_000 });
    await cards(B)
      .getByRole("img", { name: "E2E A is verified" })
      .waitFor({ timeout: 10_000 });
    t.expect(true, "each sees a shield beside the other");
    await A.keyboard.press("Escape");
    await A.screenshot({ path: `${t.results}/verify-A-shield.png` });

    // B starts over with a new identity and comes back.
    await B.getByRole("button", { name: "Leave call" }).click();
    await withCallIdentity(B, (settings) => startOver(B, settings));
    await joinVoice(t, B);

    const warning = A.getByRole("alert").filter({
      hasText: "E2E B's security code changed",
    });
    await warning.waitFor({ timeout: 20_000 });
    t.expect(
      (await cards(A)
        .getByRole("img", { name: "E2E B is verified" })
        .count()) === 0,
      "the shield goes when the key changes; a warning shows; the call goes on",
    );
    await A.screenshot({ path: `${t.results}/verify-A-warning.png` });
    await A.emulateMedia({ colorScheme: "dark" });
    await A.screenshot({ path: `${t.results}/verify-A-warning-dark.png` });
    await A.emulateMedia({ colorScheme: null });

    // Leave things as they were for the next runs.
    await forgetEachOther(t);
    await A.getByRole("button", { name: "Leave call" }).click();
    await B.getByRole("button", { name: "Leave call" }).click();
  },
};
