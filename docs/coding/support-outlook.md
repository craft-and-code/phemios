# Integrated Support with Outlook and Cloudflare

This operator guide configures the existing Phémios Support form. Only the publisher authorizes a Microsoft mailbox; application users do not sign in to Microsoft. Requests follow Phémios → the private-configuration Worker → Microsoft Graph → the fixed support inbox. No personal sending domain or separately rented server is required.

## Prerequisites and costs

Use Node.js 22+ and this Phémios checkout. You need a Cloudflare account on **Workers Free**, a working Outlook.com/Microsoft 365 mailbox, and access to **App registrations** in a Microsoft Entra tenant. An Outlook.com login alone does not guarantee this administrative access. Microsoft's [registration prerequisites](https://learn.microsoft.com/en-us/graph/auth-register-app-v2) describe the tenant/role requirement and free Azure account option. Resolve this access before configuring Cloudflare; this guide does not require provisioning paid Azure hosting.

[Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) includes 100,000 requests/day. [KV Free](https://developers.cloudflare.com/kv/platform/pricing/) includes 100,000 reads and 1,000 writes/day. This relay uses KV only for an AES-256-GCM-encrypted renewable credential; it stores no tickets. Requests beyond free limits can fail. The mailbox's normal sending limits, organization policies and existing licensing still apply. This is not a physical deployment or deliverability acceptance record.

## 1. Register the Microsoft application

1. Open [Microsoft Entra](https://entra.microsoft.com/) → **Identity → Applications → App registrations → New registration**.
2. Name it `Phemios Support`.
3. For an Outlook.com/Hotmail/Live personal mailbox, choose **Personal Microsoft accounts only**. For a work/school mailbox, choose **Accounts in this organizational directory only** and record the Directory (tenant) ID.
4. Leave Redirect URI empty and register the application. Record the **Application (client) ID**.
5. Under **API permissions**, remove the default `User.Read` permission if present. Add **Microsoft Graph → Delegated permissions → Mail.Send**. Do not select Application permissions or mailbox-read permissions. The setup helper also requests the standard `offline_access` scope so the relay can renew its authorization.
6. Under **Authentication → Advanced settings**, set **Allow public client flows → Yes**, then save. This enables the operator's device-code setup; no client secret or mailbox password is used.

Sources: [application registration](https://learn.microsoft.com/en-us/graph/auth-register-app-v2), [device/public-client configuration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration), [sendMail permissions](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0). Organization policy can require administrator consent or prohibit device authorization; the relay cannot bypass that policy.

## 2. Create the private Cloudflare configuration

Run from the Phémios checkout, substituting its local path:

```sh
cd /path/to/phemios
cp support/wrangler.outlook.toml support/wrangler.outlook.local.toml
npx wrangler@4 login
npx wrangler@4 kv namespace create OUTLOOK_AUTH --config support/wrangler.outlook.local.toml
```

The local TOML copy is ignored by Git. In that copy replace:

| Setting             | Value                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------- |
| `OUTLOOK_CLIENT_ID` | The Microsoft Application (client) ID                                                   |
| `OUTLOOK_TENANT`    | `consumers` for a personal mailbox; the Directory (tenant) ID for a work/school mailbox |
| KV namespace `id`   | The namespace ID returned by Wrangler                                                   |

Keep `SUPPORT_PROVIDER = "outlook"`, the binding name `OUTLOOK_AUTH`, and the reviewed rate limits. The template's rate-limit namespace IDs 1503/1504 must be unused by other unrelated limits in this Cloudflare account.

Create the Worker:

```sh
npx wrangler@4 deploy --config support/wrangler.outlook.local.toml
```

Record the HTTPS `workers.dev` URL returned by Wrangler. Until the secrets and authorization below are installed, ticket submissions intentionally fail as unavailable.

## 3. Authorize the sender mailbox

Use the same client ID and tenant as in the local TOML:

```sh
node support/authorize-outlook.mjs --client-id YOUR_APPLICATION_CLIENT_ID --tenant consumers
```

For a work/school account, replace `consumers` with the Directory (tenant) ID.

The helper prints a Microsoft sign-in URL and a short-lived code. Open that URL yourself, enter the code, select the intended support sender mailbox, and approve sending mail and maintaining that access. Complete any password/MFA prompts directly in Microsoft. No Phémios user account or library is involved.

After authorization, the helper prints a new temporary directory containing:

- `key.txt`: the random encryption key, owner-readable only;
- `authorization.json`: the encrypted refresh credential, bound to this exact client ID and tenant, also owner-readable only.

No access or refresh token is printed. Keep the key and authorization out of the checkout. Use the actual directory printed by the helper in the next step; the path below is a placeholder:

```sh
phemios_outlook_setup_dir="/path/printed/by/the/helper"
```

## 4. Install secrets and the encrypted authorization

The first two commands prompt for their values. Enter a raw email address, without a display name or angle brackets:

```sh
npx wrangler@4 secret put SUPPORT_TO --config support/wrangler.outlook.local.toml
npx wrangler@4 secret put SUPPORT_FROM --config support/wrangler.outlook.local.toml
npx wrangler@4 secret put OUTLOOK_TOKEN_KEY --config support/wrangler.outlook.local.toml < "$phemios_outlook_setup_dir/key.txt"
npx wrangler@4 kv key put outlook-refresh-v1 --binding OUTLOOK_AUTH --path "$phemios_outlook_setup_dir/authorization.json" --remote --config support/wrangler.outlook.local.toml
```

`SUPPORT_TO` is the fixed inbox receiving tickets. `SUPPORT_FROM` must be the primary email address of the mailbox authorized in step 3. They can be the same Outlook address. The requested `Mail.Send` permission does not grant sending as an arbitrary other mailbox.

Do not create a `RESEND_API_KEY` for this Worker. Do not put these secrets in Phémios settings or a Vite variable. The Worker renews access tokens and persists rotated refresh credentials encrypted in KV before sending. KV [propagation is eventually consistent](https://developers.cloudflare.com/kv/concepts/how-kv-works/); wait about a minute after initial installation or reauthorization before testing.

Once both uploads succeed, remove only the two setup files created above:

```sh
rm -- "$phemios_outlook_setup_dir/key.txt" "$phemios_outlook_setup_dir/authorization.json"
rmdir -- "$phemios_outlook_setup_dir"
```

If an upload failed, retain the files privately until it succeeds or restart setup. There is no need to retain these local files after activation: a new authorization can generate a replacement pair.

## 5. Build Phémios with the public relay URL

Append `/ticket` to the actual HTTPS Worker URL. This public URL is the only Support configuration shipped in the App:

```sh
PHEMIOS_SUPPORT_URL="https://phemios-support-outlook.YOUR_SUBDOMAIN.workers.dev/ticket" npm run build:native
```

For development instead:

```sh
PHEMIOS_SUPPORT_URL="https://phemios-support-outlook.YOUR_SUBDOMAIN.workers.dev/ticket" npm run tauri dev
```

The current native form rejects redirects/private network destinations and validates the matching ticket receipt. Browser/Storybook previews are not a delivery test; the relay refuses browser-origin submissions by design.

## 6. Verify delivery yourself

Open Support in the newly built native App. Send a short clearly identified test without a diagnostic first. Verify both the matching App receipt and the message in the intended Outlook inbox. Reply to that message if a reply address was supplied. Then submit one controlled test with the optional diagnostic and verify the JSON attachment. No real submission is performed by the source tests.

A receipt confirms Microsoft's `202 Accepted`, not final delivery to the inbox. The relay never retries a mail POST automatically. Microsoft Graph does not provide the Resend adapter's 24-hour idempotency key guarantee; manually resending after an uncertain network failure can create a duplicate.

## Maintenance and troubleshooting

- **No App Send action:** rebuild the native App with the valid HTTPS `/ticket` URL, not just the frontend.
- **Worker unavailable / 503:** check the local TOML's client/tenant/KV values and all three secrets. Placeholders are not valid deployment values.
- **Delivery / 502:** check that the configured sender matches the authorized mailbox, the authorization was uploaded, KV free quotas remain available, and Microsoft still permits the grant. Public responses intentionally omit token/provider details.
- **Setup refuses or expires:** verify the account type, public-client setting and delegated `Mail.Send`; rerun the helper when ready to approve the short-lived code. Do not grant unrelated read permissions to work around an error.
- **Authorization revoked or inactive too long:** repeat steps 3–4 to install a new key/authorization pair, then allow KV propagation. Refresh credentials are rotated during actual use, but Microsoft can require a new interactive authorization. The [default non-SPA lifetime](https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens) is 90 days; a relay unused that long can require setup again. No scheduled keepalive or automatic email is sent.
- **Need to stop access:** revoke this application's authorization in the Microsoft account/organization and disable the Worker. Deleting a local setup file alone does not revoke the deployed grant.

## Software verification

```sh
node --test tests/support-relay.test.mjs tests/support-outlook.test.mjs
```

The isolated fixtures cover the fixed recipient, optional UTF-8 diagnostic, browser-origin/input refusal, authenticated encryption and corruption, exact client/authority binding, sending-only grants, encrypted token rotation before mail delivery, concurrent refresh sharing, expiration/retry and device-code refusal/deadline/host validation. They use fictional accounts and mocked Microsoft/KV services. Actual Microsoft consent, Cloudflare deployment and inbox receipt remain operator acceptance.
