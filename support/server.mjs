// Run behind an HTTPS reverse proxy. Keep the secrets and the HTTP service on the host.
import { createServer } from "node:http";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import worker from "./worker.mjs";

export function limiter(limit) {
  let windowStart = Math.floor(Date.now() / 60_000);
  const counts = new Map();
  return {
    async limit({ key }) {
      const now = Math.floor(Date.now() / 60_000);
      if (now !== windowStart) {
        counts.clear();
        windowStart = now;
      }
      const count = counts.get(key) ?? 0;
      if (count >= limit || (!counts.has(key) && counts.size >= 1024)) return { success: false };
      counts.set(key, count + 1);
      return { success: true };
    },
  };
}

export function supportServer(settings) {
  const env = { ...settings, SUPPORT_LIMIT: limiter(3), SUPPORT_BUDGET: limiter(15) };
  return createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, async (req, res) => {
    try {
      if (!req.url?.startsWith("/") || req.url.startsWith("//")) {
        res.writeHead(400, { "Cache-Control": "no-store" }).end();
        return;
      }
      const headers = new Headers(req.headers);
      // Use only the TCP peer by default. Behind a proxy, opt in to the one header
      // that the loopback proxy must overwrite; never accept a forwarded chain.
      const peer = req.socket.remoteAddress ?? "";
      const trusted =
        settings.SUPPORT_TRUST_LOCAL_PROXY === "1" &&
        ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer);
      const forwarded = trusted ? headers.get("X-Support-Client-IP") : null;
      const key = forwarded && isIP(forwarded) ? forwarded : peer;
      headers.set("CF-Connecting-IP", key);
      const method = req.method;
      const response = await worker.fetch(
        new Request(new URL(req.url, "http://localhost"), {
          method,
          headers,
          ...(method === "POST" ? { body: Readable.toWeb(req), duplex: "half" } : {}),
        }),
        env,
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(400, { "Cache-Control": "no-store" });
      res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (["SUPPORT_TO", "SUPPORT_FROM", "RESEND_API_KEY"].some((key) => !process.env[key]))
    throw new Error(
      "Configure SUPPORT_TO, SUPPORT_FROM and RESEND_API_KEY in the private env file.",
    );
  const port = Number(process.env.SUPPORT_PORT ?? 8789);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid SUPPORT_PORT");
  supportServer(process.env).listen(port, "127.0.0.1", () =>
    console.log(`Support relay on port ${port}`),
  );
}
