// SPDX-License-Identifier: AGPL-3.0-only
// A call that ended leaves nothing running: its encryption worker, which holds
// the call's keys, goes with it, call after call (ADR 0200).
import { APP } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

export default {
  name: "calls end whole",
  async run(t) {
    const { A } = t;
    await A.goto(APP + t.channelUrl());
    await A.getByRole("textbox", { name: /^Message / }).waitFor();
    const before = A.workers().length;
    for (let i = 1; i <= 2; i++) {
      if (i === 1) await joinVoice(t, A);
      else {
        // Without a reload, which would end every worker by itself.
        await A.locator(".side-list")
          .getByRole("button", { name: /^Join / })
          .first()
          .click();
        await A.getByRole("button", { name: /^Voice connected:/ }).waitFor();
      }
      t.expect(
        A.workers().length === before + 1,
        `call ${i}: one encryption worker (${A.workers().length - before})`,
      );
      await A.getByRole("button", { name: /^(Leave|Disconnect)/ })
        .first()
        .click();
      await t.until(
        async () => A.workers().length === before,
        `call ${i} over: its worker is gone`,
        5_000,
      );
    }
  },
};
