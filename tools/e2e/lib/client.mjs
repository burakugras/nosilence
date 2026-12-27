// SPDX-License-Identifier: AGPL-3.0-only
// The client the browsers load: built once per run (about a second) and served
// bundled, 13 requests a page instead of the development server's 400. It is
// a development build: React's checks and the test hooks behind
// `import.meta.env.DEV` stay, and the web build's CSP applies (ADR 0156).
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../../client", import.meta.url));

/** App modules the scenarios call past the interface: /e2e/<name>.js. */
const MODULES = {
  sealedMessages: "src/keys/sealedMessages.ts",
  i18n: "src/i18n/index.ts",
};

/** Builds and serves it on a free port; { url, close }. */
export async function serveClient() {
  // Vite reads it for `import.meta.env.DEV` and for React's development build.
  process.env.NODE_ENV = "development";
  const require = createRequire(join(root, "package.json"));
  const vite = await import(pathToFileURL(require.resolve("vite")));
  const outDir = mkdtempSync(join(tmpdir(), "nosilence-e2e-client-"));
  const clear = () => rmSync(outDir, { recursive: true, force: true });
  try {
    await vite.build({
      root,
      mode: "development",
      logLevel: "error",
      build: {
        outDir,
        emptyOutDir: true,
        minify: false,
        reportCompressedSize: false,
        rollupOptions: {
          input: {
            index: join(root, "index.html"),
            ...Object.fromEntries(
              Object.entries(MODULES).map(([k, v]) => [k, join(root, v)]),
            ),
          },
          preserveEntrySignatures: "allow-extension",
          output: {
            entryFileNames: (c) =>
              c.name in MODULES ? "e2e/[name].js" : "assets/[name]-[hash].js",
          },
        },
      },
    });
    const server = await vite.preview({
      root,
      mode: "development",
      // A page that closes cuts its WebSocket: not worth a line each.
      logLevel: "silent",
      build: { outDir },
      preview: { host: "127.0.0.1", port: 5190, strictPort: false },
    });
    return {
      url: server.resolvedUrls.local[0].replace(/\/$/, ""),
      close: async () => {
        // Not awaited to the end: open WebSockets would hold it.
        void server.close();
        clear();
      },
    };
  } catch (e) {
    clear();
    throw e;
  }
}
