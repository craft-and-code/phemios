import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { supportServer } from "../support/server.mjs";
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

test("self-hosted relay delivers only to the server mailbox and ignores forwarded client spoofing", async (t) => {
  const request = globalThis.fetch;
  const deliveries = t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body).to, [env.SUPPORT_TO]);
    return new Response(null, { status: 201 });
  });
  const relay = supportServer(env);
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  t.after(() => relay.close());
  const url = `http://127.0.0.1:${relay.address().port}/ticket`;
  for (let n = 0; n < 4; n++) {
    const response = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": `192.0.2.${n}`,
        "X-Support-Client-IP": `198.51.100.${n}`,
      },
      body: JSON.stringify({ ...ticket, to: "intruder@example.invalid" }),
    });
    assert.equal(response.status, n < 3 ? 200 : 429);
    await response.text();
  }
  assert.equal(deliveries.mock.callCount(), 3);
});

test("the older Node runtime can encode a UTF-8 diagnostic and handles preflight and opt-out", async (t) => {
  const request = globalThis.fetch;
  let mail;
  const deliveries = t.mock.method(globalThis, "fetch", async (_url, options) => {
    mail = JSON.parse(options.body);
    return new Response(null, { status: 201 });
  });
  const prior = Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toBase64");
  Object.defineProperty(Uint8Array.prototype, "toBase64", { configurable: true, value: undefined });
  t.after(() => {
    if (prior) Object.defineProperty(Uint8Array.prototype, "toBase64", prior);
    else delete Uint8Array.prototype.toBase64;
  });
  const relay = supportServer(env);
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  t.after(() => relay.close());
  const url = `http://127.0.0.1:${relay.address().port}/ticket`;
  const preflight = await request(url, {
    method: "OPTIONS",
    headers: { Origin: env.SUPPORT_WEB_ORIGIN, "Access-Control-Request-Method": "POST" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), env.SUPPORT_WEB_ORIGIN);
  const post = async (body) => {
    const response = await request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: env.SUPPORT_WEB_ORIGIN },
      body: JSON.stringify(body),
    });
    return { status: response.status, payload: await response.json() };
  };
  assert.equal((await post({ ...ticket, replyTo: "bad\0@example.invalid" })).status, 400);
  const diagnostic = { schema: 1, message: "Système · État de l’application" };
  assert.deepEqual(await post({ ...ticket, diagnostic }), {
    status: 200,
    payload: { id: ticket.id },
  });
  assert.deepEqual(
    JSON.parse(Buffer.from(mail.attachments[0].content, "base64").toString("utf8")),
    diagnostic,
  );
  assert.equal((await post({ ...ticket, diagnostic: undefined })).status, 200);
  assert.equal(Object.hasOwn(mail, "attachments"), false);
  assert.equal(deliveries.mock.callCount(), 2);
});
