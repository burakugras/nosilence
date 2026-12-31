// SPDX-License-Identifier: AGPL-3.0-only
// What this device keeps can break: broken settings, broken keys, or a key
// store that fails or never answers. The app opens and reads its messages; the
// keys come from the server, and nothing is written over a store that fails
// (ADR 0201).
import { APP } from "../lib/api.mjs";
import { signedInPage } from "../lib/browser.mjs";
import { say } from "../lib/ui.mjs";

export default {
  name: "broken key store",
  async run(t) {
    const errors = [];
    const P = await signedInPage(t.A.context().browser(), t.a, errors);
    const words = `still readable ${Date.now().toString(36)}`;
    await P.goto(APP + t.channelUrl());
    await say(P, words);

    const reads = async (what) => {
      await P.goto(APP + t.channelUrl());
      await P.getByRole("list", { name: "Messages" })
        .getByText(words)
        .waitFor({ timeout: 15_000 });
      t.expect(errors.length === 0, `${what}: opens and reads (${errors})`);
    };

    for (const bad of ["{", "null", '[1,null,{"a":null}]', "99999999999"]) {
      await P.evaluate((bad) => {
        for (const name of [
          "collapsedCategories",
          "recentReactions",
          "voice-settings",
          "sounds",
          "notifications",
          "language",
        ])
          localStorage.setItem(`nosilence.${name}`, bad);
        for (const key of Object.keys(localStorage))
          localStorage.setItem(key, bad);
      }, bad);
      await reads(`settings ${bad}`);
    }
    await P.evaluate(() => localStorage.clear());

    await P.evaluate(async () => {
      const db = await new Promise((done) => {
        const asked = indexedDB.open("nosilence-keys", 1);
        asked.onsuccess = () => done(asked.result);
      });
      const tx = db.transaction("account", "readwrite");
      const store = tx.objectStore("account");
      const ids = store.getAllKeys();
      ids.onsuccess = () => {
        const broken = {
          secret: new Uint8Array(64),
          publicKey: new Uint8Array(64),
        };
        for (const id of ids.result) store.put(broken, id);
      };
      await new Promise((done) => (tx.oncomplete = done));
      db.close();
    });
    await reads("broken keys");

    await P.context().addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, version) {
        if (name !== "nosilence-keys") return open.call(this, name, version);
        const asked = {};
        // As a browser with a broken database: an error, or nothing at all.
        if (window.name !== "hangs")
          setTimeout(() => {
            asked.error = new DOMException("backing store", "UnknownError");
            asked.onerror?.({});
          });
        return asked;
      };
    });
    await reads("a store that fails");
    await P.evaluate(() => (window.name = "hangs"));
    await reads("a store that never answers");
    await P.context().close();
  },
};
