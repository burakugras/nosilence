// SPDX-License-Identifier: AGPL-3.0-only
// A voice room's scene (ADR 0071): the voice channel's page shows its people
// as large cards above its chat; who speaks is framed; the call controls are
// in the room header; leaving and joining work from the room itself.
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
    const cards = room.getByRole("list", { name: "In the room" });
    await t.until(
      async () => (await cards.getByRole("listitem").count()) === 2,
      "both are in the room",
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

    // Someone speaks (the fake microphones talk): their card is framed.
    await cards
      .locator(".voice-card.speaking")
      .first()
      .waitFor({ timeout: 15_000 });
    t.expect(true, "who speaks is marked in the room");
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

    // B leaves from the room; A sees one card left.
    const bRoom = await openRoom(B);
    await bRoom.getByRole("button", { name: "Leave the room" }).click();
    await t.until(
      async () => (await cards.getByRole("listitem").count()) === 1,
      "leaving takes the card away",
      10_000,
    );

    // Not in the call: joining is under the cards.
    await bRoom.getByRole("button", { name: "Join the room" }).click();
    await bRoom.getByText("You are here").waitFor({ timeout: 20_000 });
    t.expect(true, "Join the room under the cards joins the call");

    // The room folds to its header line.
    await room.getByRole("button", { name: "Hide the room" }).click();
    t.expect(
      (await room.getByRole("list", { name: "In the room" }).count()) === 0,
      "the room folds",
    );
    await room.getByRole("button", { name: "Show the room" }).click();
  },
};
