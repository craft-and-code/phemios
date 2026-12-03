// Operator-owned Outlook delivery. Refresh credentials stay encrypted outside the App.
import { Buffer } from "node:buffer";
export const outlookRecord = "outlook-refresh-v1";
const scope = "https://graph.microsoft.com/Mail.Send offline_access";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cached = new WeakMap();

export function outlookConfiguration(env) {
  const client = env.OUTLOOK_CLIENT_ID,
    tenant = env.OUTLOOK_TENANT ?? "consumers";
  if (
    !uuid.test(client ?? "") ||
    !(["consumers", "organizations", "common"].includes(tenant) || uuid.test(tenant))
  )
    throw Error("Invalid Outlook application configuration");
  return { client, tenant };
}
function credential(value) {
  if (typeof value !== "string" || !value || value.length > 32768 || /[\r\n\0]/u.test(value))
    throw Error("Invalid Microsoft credential");
  return value;
}
async function key(secret) {
  if (!/^[0-9a-f]{64}$/i.test(secret ?? "")) throw Error("Invalid Outlook encryption key");
  return crypto.subtle.importKey("raw", Buffer.from(secret, "hex"), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
function context(env, iv) {
  const { client, tenant } = outlookConfiguration(env);
  return {
    name: "AES-GCM",
    iv,
    additionalData: new TextEncoder().encode(`phemios-support/v1/${tenant}/${client}`),
  };
}
export async function sealRefreshToken(env, refresh) {
  credential(refresh);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    context(env, iv),
    await key(env.OUTLOOK_TOKEN_KEY),
    new TextEncoder().encode(refresh),
  );
  return JSON.stringify({
    version: 1,
    iv: Buffer.from(iv).toString("base64"),
    data: Buffer.from(data).toString("base64"),
  });
}
export async function openRefreshToken(env, record) {
  if (typeof record !== "string" || record.length > 65536)
    throw Error("Missing Outlook authorization");
  const { version, iv, data } = JSON.parse(record);
  if (
    version !== 1 ||
    typeof iv !== "string" ||
    typeof data !== "string" ||
    iv.length > 32 ||
    data.length > 65536
  )
    throw Error("Invalid Outlook authorization");
  const nonce = Buffer.from(iv, "base64");
  if (nonce.length !== 12) throw Error("Invalid Outlook authorization");
  const value = await crypto.subtle.decrypt(
    context(env, nonce),
    await key(env.OUTLOOK_TOKEN_KEY),
    Buffer.from(data, "base64"),
  );
  return credential(new TextDecoder("utf-8", { fatal: true }).decode(value));
}
export async function microsoftJson(response) {
  if (!response.body) throw Error("Missing Microsoft response");
  const reader = response.body.getReader(),
    chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 65536) {
      await reader.cancel();
      throw Error("Microsoft response too large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export async function microsoftTokenRequest(env, endpoint, parameters) {
  const { client, tenant } = outlookConfiguration(env);
  if (!["devicecode", "token"].includes(endpoint)) throw Error("Invalid Microsoft operation");
  const response = await fetch(
    `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/${endpoint}`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...parameters, client_id: client }),
    },
  );
  return { ok: response.ok, value: await microsoftJson(response) };
}
export function microsoftGrant(value) {
  const scopes = typeof value?.scope === "string" ? value.scope.toLowerCase().split(/\s+/u) : [];
  if (
    value?.token_type?.toLowerCase() !== "bearer" ||
    !scopes.some((s) => s === "mail.send" || s === "https://graph.microsoft.com/mail.send") ||
    !Number.isSafeInteger(value.expires_in) ||
    value.expires_in < 1 ||
    value.expires_in > 86400
  )
    throw Error("Microsoft did not grant mail sending");
  credential(value.access_token);
  if (value.refresh_token !== undefined) credential(value.refresh_token);
  return value;
}
async function accessToken(env) {
  const previous = cached.get(env);
  if (previous && previous.until > Date.now()) return previous.pending;
  const entry = { until: Infinity, pending: undefined };
  entry.pending = (async () => {
    const refresh = await openRefreshToken(env, await env.OUTLOOK_AUTH.get(outlookRecord));
    const reply = await microsoftTokenRequest(env, "token", {
      grant_type: "refresh_token",
      refresh_token: refresh,
      scope,
    });
    if (!reply.ok) throw Error("Outlook authorization must be renewed");
    const grant = microsoftGrant(reply.value);
    // Publish rotated credentials before sending; a failed write cannot silently lose them.
    if (grant.refresh_token)
      await env.OUTLOOK_AUTH.put(outlookRecord, await sealRefreshToken(env, grant.refresh_token));
    entry.until = Date.now() + Math.max(0, grant.expires_in - 120) * 1000;
    return grant.access_token;
  })();
  cached.set(env, entry);
  try {
    return await entry.pending;
  } catch (error) {
    if (cached.get(env) === entry) cached.delete(env);
    throw error;
  }
}
export async function sendOutlook(env, ticket, attachment) {
  const access = await accessToken(env);
  const response = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        from: { emailAddress: { address: env.SUPPORT_FROM, name: "Phémios" } },
        toRecipients: [{ emailAddress: { address: env.SUPPORT_TO } }],
        subject: `[Phémios] ${ticket.subject}`,
        body: { contentType: "Text", content: `Ticket: ${ticket.id}\n\n${ticket.description}` },
        ...(ticket.replyTo ? { replyTo: [{ emailAddress: { address: ticket.replyTo } }] } : {}),
        ...(attachment
          ? {
              attachments: [
                {
                  "@odata.type": "#microsoft.graph.fileAttachment",
                  name: attachment.filename,
                  contentType: "application/json",
                  contentBytes: attachment.content,
                },
              ],
            }
          : {}),
      },
    }),
  });
  // Graph's acknowledgement has no JSON body; it confirms acceptance, not inbox delivery.
  return response.status === 202;
}
export { scope as outlookScope };
