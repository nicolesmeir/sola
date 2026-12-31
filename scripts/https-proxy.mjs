#!/usr/bin/env node
/**
 * Test-only HTTPS front door for the E2E suite: terminates TLS and forwards to the local
 * frontend over HTTP, like Railway's edge does in deployment. Running E2E over HTTPS
 * means browsers apply real `__Secure-` cookie rules, so cookie bugs that only appear in
 * production (e.g. deletions without `Secure`) fail the suite.
 *
 *   node scripts/https-proxy.mjs <listen port> <target port>
 *
 * The certificate is self-signed, generated with openssl at startup into a temporary
 * directory, valid for one day, and never written to the repo.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [listenPort, targetPort] = process.argv.slice(2).map(Number);
if (!listenPort || !targetPort) {
  console.error("usage: node scripts/https-proxy.mjs <listen port> <target port>");
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "sola-e2e-tls-"));
const keyFile = join(dir, "key.pem");
const certFile = join(dir, "cert.pem");
execFileSync(
  "openssl",
  ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyFile, "-out", certFile,
    "-subj", "/CN=localhost", "-days", "1", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"],
  { stdio: "ignore" },
);
const tls = { key: readFileSync(keyFile), cert: readFileSync(certFile) };
rmSync(dir, { recursive: true, force: true });

function handler(req, res) {
  const upstream = http.request(
    {
      host: "127.0.0.1",
      port: targetPort,
      method: req.method,
      path: req.url,
      // Keep the public Host (Next checks Server Action origins against it) and say it was HTTPS.
      headers: { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": req.headers.host },
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

// Loopback only (IPv4 and IPv6, since "localhost" may resolve to either). Never reachable
// from other machines. IPv6 is optional: skipped where the host has no ::1.
for (const host of ["127.0.0.1", "::1"]) {
  https
    .createServer(tls, handler)
    .on("error", (err) => {
      if (host === "::1" && (err.code === "EADDRNOTAVAIL" || err.code === "EAFNOSUPPORT")) return;
      console.error(`E2E HTTPS proxy failed on ${host}: ${err.code ?? err.message}`);
      process.exit(1);
    })
    .listen(listenPort, host, () => console.log(`E2E HTTPS proxy: https://[${host}]:${listenPort} → http://127.0.0.1:${targetPort}`));
}
