// Explicit operator setup only. Never imported by the desktop application or Worker.
import { Buffer } from "node:buffer";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  outlookConfiguration,
  microsoftGrant,
  microsoftTokenRequest,
  outlookScope,
  sealRefreshToken,
} from "./outlook.mjs";

export async function authorizeOutlook(
  env,
  { show, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now = Date.now } = {},
) {
  outlookConfiguration(env);
  const initial = await microsoftTokenRequest(env, "devicecode", { scope: outlookScope });
  const code = initial.value;
  if (
    !initial.ok ||
    typeof code.device_code !== "string" ||
    code.device_code.length > 32768 ||
    typeof code.user_code !== "string" ||
    !/^[A-Z0-9-]{4,32}$/i.test(code.user_code) ||
    !Number.isInteger(code.expires_in) ||
    code.expires_in < 1 ||
    code.expires_in > 1800 ||
    !Number.isInteger(code.interval) ||
    code.interval < 1 ||
    code.interval > 60
  )
    throw Error(
      "Microsoft could not start authorization. Check the application and public client flow.",
    );
  const url = new URL(code.verification_uri);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !["microsoft.com", "www.microsoft.com", "login.microsoftonline.com"].includes(url.hostname)
  )
    throw Error("Unexpected Microsoft verification address");
  const deadline = now() + code.expires_in * 1000;
  show?.({ uri: url.href, code: code.user_code });
  let interval = code.interval * 1000;
  while (now() < deadline) {
    await wait(interval);
    if (now() >= deadline) break;
    const reply = await microsoftTokenRequest(env, "token", {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: code.device_code,
    });
    if (reply.ok) {
      const grant = microsoftGrant(reply.value);
      if (!grant.refresh_token) throw Error("Microsoft did not grant offline access");
      return grant.refresh_token;
    }
    if (reply.value?.error === "authorization_pending") continue;
    if (reply.value?.error === "slow_down") {
      interval += 5000;
      continue;
    }
    throw Error("Microsoft authorization failed or was declined. Start the setup again.");
  }
  throw Error("Microsoft authorization expired. Start the setup again.");
}

export async function createOutlookSetup(env, refresh) {
  outlookConfiguration(env);
  const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  const directory = await mkdtemp(join(tmpdir(), "phemios-outlook-"));
  await writeFile(join(directory, "key.txt"), secret, { flag: "wx", mode: 0o600 });
  await writeFile(
    join(directory, "authorization.json"),
    await sealRefreshToken({ ...env, OUTLOOK_TOKEN_KEY: secret }, refresh),
    { flag: "wx", mode: 0o600 },
  );
  return directory;
}

async function main() {
  const { values } = parseArgs({
    options: {
      "client-id": { type: "string" },
      tenant: { type: "string", default: "consumers" },
    },
  });
  const env = { OUTLOOK_CLIENT_ID: values["client-id"], OUTLOOK_TENANT: values.tenant };
  const refresh = await authorizeOutlook(env, {
    show: ({ uri, code }) => {
      console.log(`Open ${uri} and enter ${code}.`);
      console.log(
        "Choose the support sender account and approve Mail.Send/offline access. Never share this code.",
      );
    },
  });
  const directory = await createOutlookSetup(env, refresh);
  console.log(`Setup files: ${directory}`);
  console.log(
    "Upload key.txt as the OUTLOOK_TOKEN_KEY Worker secret, then authorization.json as the outlook-refresh-v1 KV value. Remove these two local files afterward.",
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.error(
      "Outlook setup failed. Verify the client ID, account type, public-client setting and granted permissions; no credential is printed.",
    );
    process.exitCode = 1;
  });
