import { Buffer } from "node:buffer";
import { outlookConfiguration, sendOutlook } from "./outlook.mjs";

// A fixed destination, bounded anonymous submissions, no ticket storage or logging.
const ceiling = 256 * 1024;
const json = (status, body) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readTicket(request) {
  let size = 0;
  const parts = [];
  if (!request.body) throw new Error("missing");
  const reader = request.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > ceiling) {
      void reader.cancel().catch(() => {});
      throw new Error("size");
    }
    parts.push(value);
  }
  return new Response(new Blob(parts)).json();
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/ticket") return json(404, { error: "not_found" });
    // Submissions come from the native HTTP adapter, never a browser application.
    if (request.headers.has("Origin")) return json(403, { error: "origin" });
    if (request.method !== "POST") return json(405, { error: "method" });
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") ?? ""))
      return json(415, { error: "type" });
    const provider = env.SUPPORT_PROVIDER ?? "resend";
    if (
      !env.SUPPORT_TO ||
      !env.SUPPORT_FROM ||
      !env.SUPPORT_LIMIT ||
      !env.SUPPORT_BUDGET ||
      !["resend", "outlook"].includes(provider) ||
      (provider === "resend" && !env.RESEND_API_KEY)
    )
      return json(503, { error: "unavailable" });
    if (provider === "outlook") {
      try {
        outlookConfiguration(env);
        if (
          !/^[0-9a-f]{64}$/i.test(env.OUTLOOK_TOKEN_KEY ?? "") ||
          !env.OUTLOOK_AUTH?.get ||
          !env.OUTLOOK_AUTH?.put
        )
          return json(503, { error: "unavailable" });
      } catch {
        return json(503, { error: "unavailable" });
      }
    }
    const ip = request.headers.get("CF-Connecting-IP");
    if (!ip || !(await env.SUPPORT_LIMIT.limit({ key: ip })).success)
      return json(429, { error: "rate_limit" });
    let ticket;
    try {
      ticket = await readTicket(request);
      if (
        !ticket ||
        typeof ticket !== "object" ||
        Array.isArray(ticket) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
          ticket.id ?? "",
        ) ||
        typeof ticket.subject !== "string" ||
        !ticket.subject.trim() ||
        ticket.subject.length > 120 ||
        /[\p{Cc}\p{Cf}]/u.test(ticket.subject) ||
        typeof ticket.description !== "string" ||
        !ticket.description.trim() ||
        ticket.description.length > 8000 ||
        typeof ticket.replyTo !== "string" ||
        (ticket.replyTo &&
          (ticket.replyTo.length > 254 ||
            !/^[^\s@<>\p{Cc}\p{Cf}]+@[^\s@<>\p{Cc}\p{Cf}]+\.[^\s@<>\p{Cc}\p{Cf}]+$/u.test(
              ticket.replyTo,
            ))) ||
        (ticket.diagnostic !== undefined &&
          (ticket.diagnostic?.schema !== 1 || Array.isArray(ticket.diagnostic)))
      )
        return json(400, { error: "ticket" });
    } catch (error) {
      return json(error.message === "size" ? 413 : 400, { error: "body" });
    }
    if (!(await env.SUPPORT_BUDGET.limit({ key: "tickets" })).success)
      return json(429, { error: "rate_limit" });
    const attachment =
      ticket.diagnostic === undefined
        ? undefined
        : {
            filename: "phemios-support.json",
            content: Buffer.from(JSON.stringify(ticket.diagnostic, null, 2), "utf8").toString(
              "base64",
            ),
          };
    try {
      if (provider === "outlook") {
        if (!(await sendOutlook(env, ticket, attachment))) return json(502, { error: "delivery" });
        return json(200, { id: ticket.id });
      }
      const delivery = await fetch("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `phemios-support/${ticket.id}`,
        },
        body: JSON.stringify({
          from: env.SUPPORT_FROM,
          to: [env.SUPPORT_TO],
          subject: `[Phémios] ${ticket.subject}`,
          text: `Ticket: ${ticket.id}\n\n${ticket.description}`,
          ...(attachment ? { attachments: [attachment] } : {}),
          ...(ticket.replyTo ? { reply_to: ticket.replyTo } : {}),
        }),
      });
      if (!delivery.ok) return json(502, { error: "delivery" });
      return json(200, { id: ticket.id });
    } catch {
      return json(502, { error: "delivery" });
    }
  },
};
