import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../support/worker.mjs";

const ticket = {
  id: "aef4006d-f371-4c50-a67f-dd5f56ce606b",
  subject: "Playback",
  description: "Silence after changing albums.",
  replyTo: "tester@example.invalid",
  diagnostic: { schema: 1, libraries: [{ state: "available" }] },
};
const env = {
  SUPPORT_TO: "private@example.invalid",
  SUPPORT_FROM: "support@example.invalid",
  RESEND_API_KEY: "fixture",
  SUPPORT_WEB_ORIGIN: "https://app.example.invalid",
  SUPPORT_LIMIT: { limit: async () => ({ success: true }) },
  SUPPORT_BUDGET: { limit: async () => ({ success: true }) },
};
function send(body, origin = env.SUPPORT_WEB_ORIGIN, options = {}) {
  return worker.fetch(
    new Request("https://relay.example.invalid/ticket", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "192.0.2.1",
        ...(origin ? { Origin: origin } : {}),
      },
      body: JSON.stringify(body),
    }),
    { ...env, ...options },
  );
}

test("only a fixed mailbox receives the explicit ticket, with the exact diagnostic and retry key", async (t) => {
  let sent;
  const mocked = t.mock.method(globalThis, "fetch", async (url, options) => {
    sent = [url, options];
    return new Response(null, { status: 201 });
  });
  const foreign = await send(ticket, "https://foreign.example.invalid");
  assert.equal(foreign.status, 403);
  assert.equal((await send({ ...ticket, subject: "bad\r\nCc: x" })).status, 400);
  assert.equal((await send({ ...ticket, unused: "a".repeat(256 * 1024) })).status, 413);
  assert.equal(
    (await send(ticket, "", { SUPPORT_BUDGET: { limit: async () => ({ success: false }) } }))
      .status,
    429,
  );
  assert.equal(mocked.mock.callCount(), 0);
  const receipt = await send({ ...ticket, to: "intruder@example.invalid" });
  assert.deepEqual(await receipt.json(), { id: ticket.id });
  assert.equal(receipt.headers.get("Access-Control-Allow-Origin"), env.SUPPORT_WEB_ORIGIN);
  const [url, options] = sent;
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(options.headers["Idempotency-Key"], `phemios-support/${ticket.id}`);
  const mail = JSON.parse(options.body);
  assert.deepEqual(mail.to, [env.SUPPORT_TO]);
  assert.equal(mail.reply_to, ticket.replyTo);
  assert.equal(mail.attachments[0].filename, "phemios-support.json");
  assert.deepEqual(
    JSON.parse(Buffer.from(mail.attachments[0].content, "base64").toString("utf8")),
    ticket.diagnostic,
  );

  mocked.mock.mockImplementation(
    async () => new Response("private provider detail", { status: 403 }),
  );
  const failed = await send({ ...ticket, diagnostic: undefined }, "");
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { error: "delivery" });
});
