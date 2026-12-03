// SPDX-License-Identifier: AGPL-3.0-only
// Link previews (ADR 0041): A writes a link; A's app makes the card (the web
// app through the server, answered here with a made-up page so the test needs
// no internet) and seals it into the message with a small picture. B sees
// the card and its picture without asking for anything about the link. A
// card taken off does not go; the setting turns previews off; a link the
// server refuses (this machine) sends without a card; direct messages too.
import { APP, freshCommunity } from "../lib/api.mjs";

const PAGE = `<!doctype html><html><head>
<title>ignored</title>
<meta property="og:title" content="Catan: the rules in ten minutes">
<meta property="og:description" content="A short guide for new players.">
<meta property="og:site_name" content="Board Games Weekly">
<meta property="og:image" content="https://games.example/catan.png">
</head><body></body></html>`;

// An 8×8 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YWODFTEMLQkAZZlQAVIPr1MAAAAASUVORK5CYII=",
  "base64",
);

async function fakeSites(page) {
  await page.route("**/api/link-preview/page", (route) => {
    const { url } = route.request().postDataJSON();
    if (!url.startsWith("https://games.example/")) return route.fallback();
    return route.fulfill({ json: { url, html: PAGE } });
  });
  await page.route("**/api/link-preview/image", (route) =>
    route.fulfill({ body: PNG, contentType: "image/png" }),
  );
}

const composerOf = (page) => page.getByRole("textbox", { name: /^Message / });
const messages = (page) => page.getByRole("list", { name: "Messages" }).first();

async function write(page, text, { card }) {
  const composer = composerOf(page);
  await composer.fill(text);
  if (card) {
    await page
      .locator(".link-draft")
      .getByRole("link", { name: "Catan: the rules in ten minutes" })
      .waitFor({ timeout: 10_000 });
  }
  await composer.press("Enter");
  await messages(page).locator("li", { hasText: text.slice(0, 12) }).last().waitFor({ timeout: 10_000 });
}

export default {
  name: "link-previews",
  async run(t) {
    const { A, B } = t;
    const tag = `lp${Date.now().toString(36)}`;
    const c = await freshCommunity(t.a, t.b, `E2E links ${tag}`);
    await fakeSites(A);
    const asked = [];
    B.on("request", (r) => {
      if (r.url().includes("link-preview") || r.url().includes("games.example")) asked.push(r.url());
    });
    for (const p of [A, B]) await p.goto(APP + t.channelUrl(c));

    // A's card goes with the message; B sees it, picture included.
    await write(A, `Rules ${tag} https://games.example/catan`, { card: true });
    const itemB = messages(B).locator("li", { hasText: `Rules ${tag}` });
    const cardB = itemB.locator(".link-card");
    await cardB.getByRole("link", { name: "Catan: the rules in ten minutes" }).waitFor({ timeout: 10_000 });
    await cardB.locator("img.link-card-picture").waitFor({ timeout: 10_000 });
    t.expect(
      (await cardB.getByText("Board Games Weekly").count()) === 1 &&
        (await cardB.getByText("A short guide for new players.").count()) === 1 &&
        (await cardB.locator("img.link-card-picture").evaluate((img) => img.naturalWidth)) > 0,
      "B sees the card: site, title, description and its picture",
    );
    t.expect(asked.length === 0, "B's app asked nothing about the link");
    t.expect(
      (await itemB.locator(".attachments").count()) === 0,
      "the card's picture is not shown as a file",
    );

    // Taken off: the message goes without it.
    await composerOf(A).fill(`No card ${tag} https://games.example/two`);
    await A.getByRole("button", { name: "Remove the link preview" }).click({ timeout: 10_000 });
    await composerOf(A).press("Enter");
    const plainB = messages(B).locator("li", { hasText: `No card ${tag}` });
    await plainB.waitFor({ timeout: 10_000 });
    t.expect((await plainB.locator(".link-card").count()) === 0, "a card taken off is not sent");

    // A link the server refuses (this machine): sent without a card.
    await composerOf(A).fill(`Local ${tag} https://localhost/secret`);
    await A.waitForTimeout(2_000);
    t.expect(
      (await A.locator(".link-draft .link-card").count()) === 0,
      "no card for this machine's address",
    );
    await composerOf(A).press("Enter");
    await messages(B).locator("li", { hasText: `Local ${tag}` }).waitFor({ timeout: 10_000 });

    // The setting turns previews off.
    await A.evaluate(() => localStorage.setItem("nosilence.linkPreviews", "off"));
    await A.reload();
    await composerOf(A).fill(`Off ${tag} https://games.example/three`);
    await A.waitForTimeout(1_500);
    t.expect((await A.locator(".link-draft").count()) === 0, "no card while previews are off");
    await composerOf(A).fill("");
    await A.evaluate(() => localStorage.removeItem("nosilence.linkPreviews"));

    // Direct messages too.
    await A.goto(`${APP}/messages/${t.dm}`);
    await B.goto(`${APP}/messages/${t.dm}`);
    await write(A, `DM ${tag} https://games.example/catan`, { card: true });
    await messages(B)
      .locator("li", { hasText: `DM ${tag}` })
      .getByRole("link", { name: "Catan: the rules in ten minutes" })
      .waitFor({ timeout: 10_000 });
    t.expect(asked.length === 0, "B's app still asked nothing about the link");
  },
};
