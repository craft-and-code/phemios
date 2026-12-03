import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../support/worker.mjs";
import { readFile, stat, rm } from "node:fs/promises";
import { join } from "node:path";
import { authorizeOutlook, createOutlookSetup } from "../support/authorize-outlook.mjs";
import {
  openRefreshToken,
  sealRefreshToken,
  outlookRecord,
  microsoftJson,
} from "../support/outlook.mjs";

const configuration = {
  SUPPORT_PROVIDER: "outlook",
  SUPPORT_TO: "inbox@example.invalid",
  SUPPORT_FROM: "sender@example.invalid",
  OUTLOOK_CLIENT_ID: "11111111-2222-4333-8444-555555555555",
  OUTLOOK_TENANT: "consumers",
  OUTLOOK_TOKEN_KEY: "ab".repeat(32),
  SUPPORT_LIMIT: { limit: async () => ({ success: true }) },
  SUPPORT_BUDGET: { limit: async () => ({ success: true }) },
};
const ticket = {
  id: "aef4006d-f371-4c50-a67f-dd5f56ce606b",
  subject: "Playback",
  description: "Paused",
  replyTo: "listener@example.invalid",
  diagnostic: { schema: 1, message: "État" },
};
const grant = (refresh = "rotated-fixture-refresh") => ({
  token_type: "Bearer",
  scope: "Mail.Send",
  expires_in: 3600,
  access_token: "fictional-access",
  refresh_token: refresh,
});
function request(body = ticket, headers = {}) {
  return new Request("https://support.example.invalid/ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1", ...headers },
    body: JSON.stringify(body),
  });
}
async function fixture() {
  let record = await sealRefreshToken(configuration, "initial-fixture-refresh");
  return {
    ...configuration,
    OUTLOOK_AUTH: {
      get: async (key) => {
        assert.equal(key, outlookRecord);
        return record;
      },
      put: async (key, value) => {
        assert.equal(key, outlookRecord);
        record = value;
      },
    },
  };
}

test("Outlook refresh credentials are encrypted and bound to the exact application and authority", async () => {
  const one = await sealRefreshToken(configuration, "private-fixture-refresh");
  const two = await sealRefreshToken(configuration, "private-fixture-refresh");
  assert.notEqual(one, two);
  assert.ok(!one.includes("private-fixture-refresh"));
  assert.equal(await openRefreshToken(configuration, one), "private-fixture-refresh");
  for (const change of [
    { OUTLOOK_TOKEN_KEY: "cd".repeat(32) },
    { OUTLOOK_TENANT: "organizations" },
    { OUTLOOK_CLIENT_ID: "aaaaaaaa-2222-4333-8444-555555555555" },
  ])
    await assert.rejects(openRefreshToken({ ...configuration, ...change }, one));
  const corrupt = JSON.parse(one);
  corrupt.data = corrupt.data.slice(0, -4) + "AAAA";
  await assert.rejects(openRefreshToken(configuration, JSON.stringify(corrupt)));
});

test("Outlook keeps the fixed mailbox, reply address and optional diagnostic, rotating credentials before send", async (t) => {
  const env = await fixture(),
    calls = [],
    messages = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, "error");
    if (url.includes("/token")) {
      assert.equal(options.body.get("client_id"), env.OUTLOOK_CLIENT_ID);
      assert.equal(options.body.get("refresh_token"), "initial-fixture-refresh");
      assert.equal(
        options.body.get("scope"),
        "https://graph.microsoft.com/Mail.Send offline_access",
      );
      return Response.json(grant());
    }
    assert.equal(url, "https://graph.microsoft.com/v1.0/me/sendMail");
    assert.equal(
      await openRefreshToken(env, await env.OUTLOOK_AUTH.get(outlookRecord)),
      "rotated-fixture-refresh",
    );
    const mail = JSON.parse(options.body).message;
    messages.push(mail);
    assert.deepEqual(mail.toRecipients, [{ emailAddress: { address: env.SUPPORT_TO } }]);
    assert.equal(mail.from.emailAddress.address, env.SUPPORT_FROM);
    assert.equal(mail.replyTo[0].emailAddress.address, ticket.replyTo);
    if (mail.attachments)
      assert.deepEqual(
        JSON.parse(Buffer.from(mail.attachments[0].contentBytes, "base64").toString("utf8")),
        ticket.diagnostic,
      );
    return new Response(null, { status: 202 });
  });
  for (const body of [
    { ...ticket, to: "intruder@example.invalid" },
    { ...ticket, diagnostic: undefined },
  ]) {
    const response = await worker.fetch(request(body), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id: ticket.id });
  }
  assert.equal(messages[0].attachments[0].name, "phemios-support.json");
  assert.equal(Object.hasOwn(messages[1], "attachments"), false);
  assert.equal(calls.filter((url) => url.includes("/token")).length, 1);
  assert.equal(calls.filter((url) => url.includes("/sendMail")).length, 2);
});

test("Outlook refuses missing setup, bad tickets and browser origins before Microsoft IO", async (t) => {
  const env = await fixture();
  const remote = t.mock.method(globalThis, "fetch", () => {
    throw Error("unexpected network");
  });
  for (const change of [
    { OUTLOOK_AUTH: undefined },
    { OUTLOOK_CLIENT_ID: "../foreign" },
    { OUTLOOK_TENANT: "foreign.example.invalid/path" },
    { OUTLOOK_TOKEN_KEY: "short" },
    { SUPPORT_PROVIDER: "foreign" },
  ])
    assert.equal((await worker.fetch(request(), { ...env, ...change })).status, 503);
  assert.equal(
    (await worker.fetch(request({ ...ticket, subject: "bad\r\nCc: x" }), env)).status,
    400,
  );
  assert.equal(
    (await worker.fetch(request(ticket, { Origin: "https://foreign.example.invalid" }), env))
      .status,
    403,
  );
  assert.equal(remote.mock.callCount(), 0);
});

test("failed token persistence or Microsoft refusal cannot report a sent ticket or leak provider details", async (t) => {
  for (const failure of ["rotate", "authorization", "mail", "wrong-status"]) {
    const env = await fixture();
    let sent = 0;
    if (failure === "rotate")
      env.OUTLOOK_AUTH.put = async () => {
        throw Error("private storage detail");
      };
    const mock = t.mock.method(globalThis, "fetch", async (url) => {
      if (url.includes("/token"))
        return failure === "authorization"
          ? Response.json({ error: "private error" }, { status: 400 })
          : Response.json(grant());
      sent++;
      return new Response("private mail detail", {
        status: failure === "wrong-status" ? 200 : 403,
      });
    });
    const response = await worker.fetch(request(), env);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "delivery" });
    assert.equal(sent, ["mail", "wrong-status"].includes(failure) ? 1 : 0);
    mock.mock.restore();
  }
});

test("concurrent Outlook sends share one token refresh and a failed refresh remains retryable", async (t) => {
  const env = await fixture();
  let refreshes = 0,
    sends = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("/token")) {
      refreshes++;
      if (refreshes === 1) return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json(grant());
    }
    sends++;
    return new Response(null, { status: 202 });
  });
  assert.equal((await worker.fetch(request(), env)).status, 502);
  const replies = await Promise.all([worker.fetch(request(), env), worker.fetch(request(), env)]);
  assert.deepEqual(
    replies.map((r) => r.status),
    [200, 200],
  );
  assert.equal(refreshes, 2);
  assert.equal(sends, 2);
});

test("operator authorization requests only sending/offline access and honors pending and slow-down", async (t) => {
  let time = 0;
  const waits = [],
    shown = [];
  let polls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/devicecode")) {
      assert.equal(
        options.body.get("scope"),
        "https://graph.microsoft.com/Mail.Send offline_access",
      );
      return Response.json({
        device_code: "fixture-device",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 900,
        interval: 5,
      });
    }
    assert.equal(options.body.get("device_code"), "fixture-device");
    polls++;
    if (polls === 1) return Response.json({ error: "authorization_pending" }, { status: 400 });
    if (polls === 2) return Response.json({ error: "slow_down" }, { status: 400 });
    return Response.json(grant());
  });
  assert.equal(
    await authorizeOutlook(configuration, {
      now: () => time,
      wait: async (ms) => {
        waits.push(ms);
        time += ms;
      },
      show: (value) => shown.push(value),
    }),
    "rotated-fixture-refresh",
  );
  assert.deepEqual(waits, [5000, 5000, 10000]);
  assert.deepEqual(shown, [{ uri: "https://microsoft.com/devicelogin", code: "ABCD-EFGH" }]);
});

test("Microsoft responses remain bounded before parsing", async () => {
  await assert.rejects(microsoftJson(new Response("a".repeat(65537))), /too large/);
});

test("Outlook discards expired cached access and uses the persisted rotated refresh token", async (t) => {
  const env = await fixture();
  let time = 0,
    requests = 0;
  t.mock.method(Date, "now", () => time);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("/token")) {
      assert.equal(
        options.body.get("refresh_token"),
        requests ? "rotated-fixture-refresh" : "initial-fixture-refresh",
      );
      requests++;
      return Response.json(grant());
    }
    return new Response(null, { status: 202 });
  });
  assert.equal((await worker.fetch(request(), env)).status, 200);
  time = 3_600_000;
  assert.equal((await worker.fetch(request(), env)).status, 200);
  assert.equal(requests, 2);
});

test("read-only Microsoft grants and corrupt stored credentials never send a message", async (t) => {
  const env = await fixture();
  let mails = 0;
  const mock = t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("/token")) return Response.json({ ...grant(), scope: "User.Read" });
    mails++;
    return new Response(null, { status: 202 });
  });
  assert.equal((await worker.fetch(request(), env)).status, 502);
  assert.equal(mails, 0);
  env.OUTLOOK_AUTH.get = async () => "corrupt";
  mock.mock.resetCalls();
  assert.equal((await worker.fetch(request(), env)).status, 502);
  assert.equal(mock.mock.callCount(), 0);
});

test("operator setup stops on refusal, expiration and an unexpected sign-in host", async (t) => {
  for (const mode of ["refused", "expired", "foreign"]) {
    let time = 0,
      shown = 0,
      polls = 0;
    const mock = t.mock.method(globalThis, "fetch", async (url) => {
      if (url.endsWith("/devicecode"))
        return Response.json({
          device_code: "fixture-device",
          user_code: "ABCD-EFGH",
          interval: 5,
          expires_in: mode === "expired" ? 5 : 900,
          verification_uri:
            mode === "foreign"
              ? "https://foreign.example.invalid/"
              : "https://microsoft.com/devicelogin",
        });
      polls++;
      return Response.json({ error: "authorization_declined" }, { status: 400 });
    });
    await assert.rejects(
      authorizeOutlook(configuration, {
        now: () => time,
        wait: async (ms) => {
          time += ms;
        },
        show: () => {
          shown++;
        },
      }),
    );
    assert.equal(polls, mode === "refused" ? 1 : 0);
    assert.equal(shown, mode === "foreign" ? 0 : 1);
    mock.mock.restore();
  }
});

test("operator setup files are private and retain only an encrypted mailbox credential", async (t) => {
  const directory = await createOutlookSetup(configuration, "private-fixture-refresh");
  t.after(() => rm(directory, { recursive: true, force: true }));
  const secret = await readFile(join(directory, "key.txt"), "utf8");
  const record = await readFile(join(directory, "authorization.json"), "utf8");
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.ok(!record.includes("private-fixture-refresh"));
  assert.equal(
    await openRefreshToken({ ...configuration, OUTLOOK_TOKEN_KEY: secret }, record),
    "private-fixture-refresh",
  );
  if (process.platform !== "win32") {
    assert.equal((await stat(directory)).mode & 0o777, 0o700);
    for (const file of ["key.txt", "authorization.json"])
      assert.equal((await stat(join(directory, file))).mode & 0o777, 0o600);
  }
});
