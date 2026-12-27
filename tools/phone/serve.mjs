// SPDX-License-Identifier: AGPL-3.0-only
// The app for a real phone on the home network, from the development stack.
// See README.md. One HTTPS port on this machine's own address leads to the
// client (built once), the server, LiveKit's signalling and file storage;
// all of those stay on 127.0.0.1.
import { execFileSync } from "node:child_process";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { createRequire } from "node:module";
import { networkInterfaces, tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PORT = 5443;
const CERT_PORT = 5480;
const DAYS = 30;
const here = fileURLToPath(new URL(".", import.meta.url));
const root = join(here, "../../client");
const cert = join(here, "cert");

const ip = process.argv[2] ?? homeAddress();
const ORIGIN = `https://${ip}:${PORT}`;
// The origin the server knows as its own web app in development.
const APP = "http://127.0.0.1:5173";
/** Paths that lead elsewhere than to the client; `strip` takes the prefix off. */
const ROUTES = [
  { prefix: "/api/", port: 4000 },
  { prefix: "/socket/", port: 4000 },
  { prefix: "/-livekit/", port: 7880, strip: true },
  { prefix: "/-storage/", port: 8333, strip: true },
];
/** Addresses in the server's answers, as the phone has to call them. */
const ADDRESSES = [
  ["ws://127.0.0.1:7880", `wss://${ip}:${PORT}/-livekit`],
  ["http://127.0.0.1:8333", `${ORIGIN}/-storage`],
  [APP, ORIGIN],
];

const forPhone = (text) =>
  ADDRESSES.reduce((t, [from, to]) => t.replaceAll(from, to), text);

/** This machine's address at home: not a virtual adapter's (WSL, Hyper-V). */
function homeAddress() {
  const found = Object.entries(networkInterfaces())
    .filter(([name]) => !/^(vEthernet|docker|br-|lo)/i.test(name))
    .flatMap(([, list]) => list)
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address)
    .filter((a) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a));
  if (found.length === 1) return found[0];
  console.error(`Give the address to use: node serve.mjs <ip> (${found})`);
  process.exit(2);
}

/**
 * A certificate for this address, and the authority the phone is told to
 * trust. The authority's key is deleted once it has signed this one: nobody,
 * this machine included, can make another certificate the phone would accept.
 */
function certificate() {
  const file = (name) => join(cert, name);
  const names = ["ca.crt", "server.crt", "server.key", "ip"];
  const fresh =
    names.every((n) => existsSync(file(n))) &&
    readFileSync(file("ip"), "utf8") === ip &&
    Date.now() - statSync(file("server.crt")).mtimeMs < (DAYS - 1) * 86_400_000;
  if (!fresh) {
    rmSync(cert, { recursive: true, force: true });
    mkdirSync(cert);
    const openssl = (...args) =>
      execFileSync("openssl", args, { cwd: cert, stdio: "pipe" });
    const key = ["-newkey", "rsa:2048", "-nodes", "-sha256"];
    writeFileSync(
      file("openssl.cnf"),
      [
        "[req]",
        "distinguished_name=dn",
        "prompt=no",
        "[dn]",
        "CN=Nosilence phone test",
        "[ca]",
        "basicConstraints=critical,CA:TRUE,pathlen:0",
        "keyUsage=critical,keyCertSign",
        "subjectKeyIdentifier=hash",
        "[server]",
        "basicConstraints=critical,CA:FALSE",
        "keyUsage=critical,digitalSignature,keyEncipherment",
        "extendedKeyUsage=serverAuth",
        `subjectAltName=IP:${ip}`,
      ].join("\n"),
    );
    const config = ["-config", "openssl.cnf"];
    try {
      openssl(
        "req",
        "-x509",
        ...config,
        "-extensions",
        "ca",
        ...key,
        "-days",
        String(DAYS),
        "-keyout",
        "ca.key",
        "-out",
        "ca.crt",
      );
      openssl(
        "req",
        ...config,
        ...key,
        "-subj",
        `/CN=${ip}`,
        "-keyout",
        "server.key",
        "-out",
        "server.csr",
      );
      openssl(
        "x509",
        "-req",
        "-in",
        "server.csr",
        "-CA",
        "ca.crt",
        "-CAkey",
        "ca.key",
        "-CAcreateserial",
        "-sha256",
        "-days",
        String(DAYS),
        "-extfile",
        "openssl.cnf",
        "-extensions",
        "server",
        "-out",
        "server.crt",
      );
    } finally {
      rmSync(file("ca.key"), { force: true });
    }
    writeFileSync(file("ip"), ip);
  }
  return {
    ca: readFileSync(file("ca.crt")),
    cert: readFileSync(file("server.crt")),
    key: readFileSync(file("server.key")),
  };
}

/** Builds the client for this address; the folder it is in. */
async function build() {
  const outDir = mkdtempSync(join(tmpdir(), "nosilence-phone-"));
  process.env.VITE_CSP_CONNECT = `${ORIGIN} wss://${ip}:${PORT}`;
  const require = createRequire(join(root, "package.json"));
  const vite = await import(pathToFileURL(require.resolve("vite")));
  await vite.build({
    root,
    logLevel: "error",
    build: { outDir, emptyOutDir: true, reportCompressedSize: false },
  });
  // The browser's errors are told here: a phone has no console to look at.
  const page = join(outDir, "index.html");
  writeFileSync(
    page,
    readFileSync(page, "utf8").replace(
      /(<script )/,
      '<script src="/-report.js"></script>$1',
    ),
  );
  return outDir;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

function serveFile(dist, path, res) {
  let file = normalize(join(dist, path));
  // Any other address is a page of the app; a missing asset is not.
  if (
    !file.startsWith(dist + sep) ||
    !existsSync(file) ||
    statSync(file).isDirectory()
  ) {
    if (extname(path)) return void res.writeHead(404).end();
    file = join(dist, "index.html");
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(file).pipe(res);
}

/** Where a request goes besides the client: options for http.request. */
function onward(req) {
  const route = ROUTES.find((r) => req.url.startsWith(r.prefix));
  if (!route) return null;
  const host = `127.0.0.1:${route.port}`;
  const headers = { ...req.headers, host };
  // Only this page becomes the app the server knows: another site's Origin
  // stays what it is, and is refused.
  if (headers.origin === ORIGIN) headers.origin = APP;
  if (route.port === 4000) delete headers["accept-encoding"];
  return {
    host: "127.0.0.1",
    port: route.port,
    method: req.method,
    path: route.strip ? req.url.slice(route.prefix.length - 1) : req.url,
    headers,
  };
}

function forward(options, req, res) {
  const upstream = http.request(options, (answer) => {
    const json =
      options.port === 4000 &&
      (answer.headers["content-type"] ?? "").startsWith("application/json");
    if (!json) {
      res.writeHead(answer.statusCode, answer.headers);
      return void answer.pipe(res);
    }
    const parts = [];
    answer.on("data", (d) => parts.push(d));
    answer.on("end", () => {
      const text = forPhone(Buffer.concat(parts).toString("utf8"));
      const headers = { ...answer.headers };
      delete headers["transfer-encoding"];
      headers["content-length"] = Buffer.byteLength(text);
      res.writeHead(answer.statusCode, headers).end(text);
    });
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}

/** WebSockets: the gateway and LiveKit's signalling. */
function upgrade(req, socket, head) {
  const options = onward(req);
  if (!options) return void socket.destroy();
  const upstream = http.request(options);
  const quiet = () => socket.destroy();
  socket.on("error", () => upstream.destroy());
  upstream.on("error", quiet);
  upstream.on("response", (answer) => {
    socket.end(`HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}\r\n\r\n`);
  });
  upstream.on("upgrade", (answer, other, first) => {
    const lines = [];
    for (let i = 0; i < answer.rawHeaders.length; i += 2)
      lines.push(`${answer.rawHeaders[i]}: ${answer.rawHeaders[i + 1]}`);
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n${lines.join("\r\n")}\r\n\r\n`,
    );
    if (first.length) socket.write(first);
    if (head.length) other.write(head);
    other.on("error", quiet);
    other.on("close", quiet);
    socket.on("close", () => other.destroy());
    other.pipe(socket).pipe(other);
  });
  upstream.end();
}

/** What the page tells: its errors, and what kind of screen it is on. */
function report(req, res) {
  let text = "";
  req.on("data", (d) => {
    text += d;
    if (text.length > 4000) req.destroy();
  });
  req.on("end", () => {
    // One line, no control characters: it comes from the network.
    console.log(`[phone] ${text.replace(/[^\x20-\x7e\u00a0-\uffff]+/g, " ")}`);
    res.writeHead(204).end();
  });
}

const keys = certificate();
const dist = await build();

const app = https.createServer(
  { cert: keys.cert, key: keys.key },
  (req, res) => {
    const options = onward(req);
    if (options) return forward(options, req, res);
    if (req.url === "/-report" && req.method === "POST")
      return report(req, res);
    if (req.url === "/-report.js") {
      res.writeHead(200, {
        "content-type": TYPES[".js"],
        "cache-control": "no-store",
      });
      return void res.end(readFileSync(join(here, "report.js")));
    }
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, ORIGIN).pathname);
    } catch {
      return void res.writeHead(400).end();
    }
    serveFile(dist, path, res);
  },
);
app.on("upgrade", upgrade);
// Once each: a phone that does not trust the certificate yet asks many times.
const told = new Set();
app.on("tlsClientError", (e, socket) => {
  const line = `[tls] ${socket.remoteAddress} ${e.code ?? e.message}`;
  if (!told.has(line)) console.log(line);
  told.add(line);
});

// An address typed without "https://" comes as plain http to the same port:
// sent on to https. A TLS connection starts with byte 22.
const toHttps = http.createServer((req, res) =>
  res.writeHead(302, { location: ORIGIN + req.url }).end(),
);
net
  .createServer((socket) => {
    socket.on("error", () => socket.destroy());
    socket.once("readable", () => {
      const first = socket.read();
      if (!first) return void socket.destroy();
      socket.unshift(first);
      (first[0] === 22 ? app : toHttps).emit("connection", socket);
    });
  })
  .listen(PORT, ip);

// Plain http, for the certificate alone: the phone cannot use https before it.
http
  .createServer((req, res) => {
    console.log(`[certificate] asked for by ${req.socket.remoteAddress}`);
    res.writeHead(200, {
      "content-type": "application/x-x509-ca-cert",
      "content-disposition": 'attachment; filename="nosilence-phone-test.crt"',
    });
    res.end(keys.ca);
  })
  .listen(CERT_PORT, ip, () => {
    console.log(`1. On the phone, once: http://${ip}:${CERT_PORT}`);
    console.log(`2. Then: ${ORIGIN}`);
  });

for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => process.exit(0));
process.on("exit", () => rmSync(dist, { recursive: true, force: true }));
