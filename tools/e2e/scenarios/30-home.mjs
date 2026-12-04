// SPDX-License-Identifier: AGPL-3.0-only
// Home (ADR 0047): friends in tabs; on the right, the voice channels friends
// are in, with Join, and the events coming up in the user's communities. A
// narrow window puts the right column on top.
import { APP, call } from "../lib/api.mjs";
import { joinVoice } from "../lib/voice.mjs";

const top = (locator) =>
  locator.evaluate((el) => Math.round(el.getBoundingClientRect().top));

export default {
  name: "home",
  async run(t) {
    const { A, B } = t;
    const voice = t.community.voice;
    const title = `E2E quiz ${Date.now() % 100000}`;
    const { event } = await call(`/api/communities/${t.community.id}/events`, {
      method: "POST",
      cookie: t.a.cookie,
      body: {
        title,
        channel_id: voice.id,
        starts_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
      },
    });

    await A.goto(`${APP}/`);
    const activity = A.getByRole("complementary", { name: "Activity" });

    // Upcoming events: this one, with its community and channel.
    const upcoming = activity
      .getByRole("list", { name: "Upcoming events" })
      .getByRole("link")
      .filter({ hasText: title });
    await upcoming.waitFor({ timeout: 10_000 });
    t.expect(
      (await upcoming.textContent()).includes(
        `${t.community.name} · ${voice.name}`,
      ),
      "the event says where",
    );

    // Tabs: B is online.
    await A.getByRole("tab", { name: /^Online/ }).click();
    await A.getByRole("list", { name: /^Online — / })
      .getByText(t.b.user.display_name, { exact: false })
      .first()
      .waitFor({ timeout: 10_000 });
    t.expect(true, "the Online tab lists B");

    // B joins voice: A's Home shows it, live.
    await joinVoice(t, B);
    const card = activity
      .getByRole("list", { name: "Friends in voice channels" })
      .getByRole("listitem")
      .filter({ hasText: t.community.name });
    await card.waitFor({ timeout: 15_000 });
    t.expect(
      (await card.textContent()).includes(t.b.user.display_name),
      "the card names B",
    );
    await A.screenshot({ path: `${t.results}/home-A-active.png` });

    // Join from Home: A is in the call without opening the community.
    await card.getByRole("button", { name: `Join ${voice.name}` }).click();
    await A.getByRole("button", { name: /^Voice connected:/ }).waitFor({
      timeout: 20_000,
    });
    await card
      .getByRole("button", { name: `In ${voice.name}` })
      .waitFor({ timeout: 10_000 });
    t.expect(new URL(A.url()).pathname === "/", "A stays on Home");

    // B leaves: the card goes.
    await B.getByRole("button", { name: "Leave call" }).click();
    await activity
      .getByText(/It is quiet for now/)
      .waitFor({ timeout: 15_000 });
    t.expect(true, "the card goes when B leaves");
    await A.getByRole("button", { name: "Leave call" }).click();

    // Narrow: the right column goes above the friends.
    const size = A.viewportSize();
    await A.setViewportSize({ width: 1000, height: size.height });
    const tabs = A.getByRole("tablist", { name: "Friends" });
    t.expect(
      (await top(activity)) < (await top(tabs)),
      "on a narrow page the activity is on top",
    );
    await A.screenshot({ path: `${t.results}/home-A-narrow.png` });
    await A.setViewportSize(size);

    await call(`/api/events/${event.id}`, {
      method: "DELETE",
      cookie: t.a.cookie,
    });
  },
};
