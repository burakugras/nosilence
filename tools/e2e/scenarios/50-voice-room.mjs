// SPDX-License-Identifier: AGPL-3.0-only
// A voice room's scene (ADR 0071): the voice channel's page shows its people
// around a table above its chat; who speaks pulses; the call's controls are in
// the room's header; leaving and joining work from the room itself.
import { setLook } from "../lib/a11y.mjs";
import { joinVoice } from "../lib/voice.mjs";

const openRoom = async (page) => {
  await page
    .locator(".side-list")
    .getByRole("link", { name: / chat/ })
    .first()
    .click();
  const room = page.getByRole("region", { name: /^Room: / });
  await room.waitFor({ timeout: 10_000 });
  return room;
};

export default {
  name: "voice room",
  async run(t) {
    const { A, B } = t;
    await joinVoice(t, A);
    await joinVoice(t, B);
    const room = await openRoom(A);
    const table = room.getByRole("list", { name: "Around the table" });
    await t.until(
      async () => (await table.getByRole("listitem").count()) === 2,
      "both sit at the table",
      10_000,
    );
    t.expect(
      (await room.textContent()).includes("2 people here") &&
        (await room.textContent()).includes("You are here"),
      "the room says how many are here, and that the user is",
    );
    t.expect(
      (await A.getByRole("textbox", { name: /^Message / }).count()) === 1,
      "the room's chat is under it",
    );

    // Someone speaks (the fake microphones talk): their seat pulses.
    await table
      .locator(".voice-card.speaking")
      .first()
      .waitFor({ timeout: 15_000 });
    t.expect(true, "who speaks is marked at the table");
    for (const theme of ["light", "dark"]) {
      await setLook(A, theme, "violet");
      await A.screenshot({ path: `${t.results}/voice-room-${theme}.png` });
    }
    await setLook(A, "light", "violet");

    // The controls in the room's header are the call's own.
    const mute = room.getByRole("button", { name: "Mute" });
    await mute.click();
    t.expect(
      (await mute.getAttribute("aria-pressed")) === "true",
      "Mute in the room mutes",
    );
    await mute.click();

    // B leaves from the room; A sees one seat left.
    const bRoom = await openRoom(B);
    await bRoom.getByRole("button", { name: "Leave the room" }).click();
    await t.until(
      async () => (await table.getByRole("listitem").count()) === 1,
      "leaving takes the seat away",
      10_000,
    );

    // Not in the call: joining is on the table.
    await bRoom.getByRole("button", { name: "Join the room" }).click();
    await bRoom.getByText("You are here").waitFor({ timeout: 20_000 });
    t.expect(true, "Join the room from the table joins the call");

    // The room folds to its header line.
    await room.getByRole("button", { name: "Hide the room" }).click();
    t.expect(
      (await room.getByRole("list", { name: "Around the table" }).count()) ===
        0,
      "the room folds",
    );
    await room.getByRole("button", { name: "Show the room" }).click();
  },
};
