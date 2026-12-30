// SPDX-License-Identifier: AGPL-3.0-only
// The microphone pulled out during a call, and none there at its start
// (ADR 0194): the user is told, and is heard again once one is plugged in.
import { heard, joinVoice } from "../lib/voice.mjs";

export default {
  name: "microphone gone",
  async run(t) {
    const { A, B } = t;
    // The computer without a microphone, and with one again.
    await A.addInitScript(() => {
      const md = navigator.mediaDevices;
      const open = md.getUserMedia.bind(md);
      const list = md.enumerateDevices.bind(md);
      let gone = sessionStorage.getItem("e2e-no-mic") === "yes";
      md.getUserMedia = (c) =>
        gone && c.audio
          ? Promise.reject(new DOMException("none", "NotFoundError"))
          : open(c);
      md.enumerateDevices = async () =>
        (await list()).filter((d) => !gone || d.kind !== "audioinput");
      window.__microphone = (there) => {
        gone = !there;
        const [mic] =
          window.__nosilenceRoom?.localParticipant.audioTrackPublications.values() ??
          [];
        const track = mic?.track?.mediaStreamTrack;
        if (gone && track) {
          track.stop();
          track.dispatchEvent(new Event("ended"));
        }
        md.dispatchEvent(new Event("devicechange"));
      };
    });
    const plugged = (there) => A.evaluate((x) => window.__microphone(x), there);
    const lost = A.getByText("Your microphone is gone: nobody hears you.");
    const mute = A.getByRole("button", { name: "Mute", exact: true });
    const hears = (what) =>
      t.until(async () => (await heard(B, 800)) > 0.02, what, 15_000);

    // None at the start: the call goes on, and the microphone comes later.
    await joinVoice(t, B);
    await A.evaluate(() => sessionStorage.setItem("e2e-no-mic", "yes"));
    await joinVoice(t, A);
    await A.getByText("The microphone could not be opened.").waitFor();
    await plugged(true);
    await hears("B hears A once a microphone is there");
    t.expect(
      (await A.getByText("The microphone could not be opened.").count()) === 0,
      "the problem is no longer shown",
    );

    // Pulled out while talking, and back.
    await plugged(false);
    await lost.waitFor();
    await plugged(true);
    await hears("B hears A after it was plugged in again");
    t.expect((await lost.count()) === 0, "nothing is said to be gone");

    // Muted while it was away: plugging it in opens nothing.
    await plugged(false);
    await lost.waitFor();
    await mute.click();
    await plugged(true);
    await lost.waitFor({ state: "detached" });
    t.expect((await heard(B, 1500)) < 0.005, "A stays muted");
    await mute.click();
    await hears("B hears A after unmuting");
  },
};
