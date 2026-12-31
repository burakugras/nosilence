// SPDX-License-Identifier: AGPL-3.0-only
// With a thread open beside it, a channel keeps its name: the tools used less
// go behind one button. Lists are drawn as lists, a code block has one frame,
// and Home's tools stand together (ADR 0197).
import { APP, freshCommunity } from "../lib/api.mjs";
import { messageAction, say, settled } from "../lib/ui.mjs";

export default {
  name: "name in view",
  async run(t) {
    const { A } = t;
    const c = await freshCommunity(t.a, t.b, "Name in view");
    await A.goto(APP + t.channelUrl(c));
    await settled(A);
    const id = await say(A, "what do we need");
    const box = A.getByRole("textbox", { name: "Message #general" });

    await box.fill("- rice\n- white *wine*\n- bread");
    await box.press("Enter");
    const list = A.locator(".message-text > ul");
    await list.waitFor();
    t.expect((await list.locator("li").count()) === 3, "a list of three");
    const look = await list.evaluate((ul) => {
      const li = ul.querySelector("li");
      return `${getComputedStyle(li).display} ${getComputedStyle(ul).listStyleType}`;
    });
    t.expect(look === "list-item disc", `it has its dots: ${look}`);

    await box.fill("```\none\ntwo\n```");
    await box.press("Enter");
    const code = A.locator(".code-block code");
    await code.waitFor();
    const frame = await code.evaluate(
      (e) => getComputedStyle(e).borderTopWidth,
    );
    t.expect(frame === "0px", `no frame around each line: ${frame}`);

    // Room for every tool, then a thread beside it.
    const more = A.getByRole("button", { name: "More", exact: true });
    t.expect((await more.count()) === 0, "all tools in a row at first");
    const row = A.locator(`[data-message-id="${id}"]`);
    await messageAction(row, "Start a thread");
    await A.locator(".thread-panel").waitFor();
    await more.waitFor();
    await settled(A); // the search folds to its icon
    const name = A.locator(".main-header h1", { hasText: "general" });
    const cut = await name.evaluate((h) => h.scrollWidth - h.clientWidth);
    t.expect(cut <= 0, `the whole name shows: ${cut}px cut`);
    await more.click();
    const menu = A.getByRole("dialog", { name: "More" });
    await settled(A);
    await A.screenshot({ path: `${t.results}/name-in-view.png` });
    await menu.getByRole("button", { name: "Pinned messages" }).click();
    const pins = A.getByRole("dialog", { name: "Pinned messages" });
    await pins.waitFor();
    // Beside the button it was opened from, not in a corner of the window.
    const at = await pins.boundingBox();
    const from = await more.boundingBox();
    t.expect(
      Math.abs(at.x - from.x) < 60 && at.y > from.y && at.y < from.y + 60,
      `the panel is at its button: ${at.x},${at.y} from ${from.x},${from.y}`,
    );
    await A.keyboard.press("Escape");
    await pins.waitFor({ state: "detached" });

    await A.goto(`${APP}/`);
    const saved = A.locator(".main-header").getByRole("button", {
      name: "Saved messages",
    });
    await saved.waitFor();
    const s = await saved.boundingBox();
    const f = await A.locator(".main-header .search-box").boundingBox();
    t.expect(
      f.x - (s.x + s.width) < 30,
      `the bookmark is beside the search: ${f.x - s.x - s.width}px`,
    );
  },
};
