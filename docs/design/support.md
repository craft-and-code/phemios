# Support tickets

The form, native diagnostic integration and relay are retained for future use. The application currently omits Support from navigation and menu customization.

The shared Support form keeps visible associated labels 7 px above their controls, matching the account form. The scoped label margin remains authoritative when the shared settings stylesheet loads after component styles, as it does in the App; the real form comparison is checked under that cascade. Successive fields retain greater separation. Like other textareas, Description leaves cursor selection to the native control so its text region and vertical resize handle can use different cursors. Its diagnostic fieldset uses 12 px interior padding without extra leading checkbox or trailing action margins. The full-height sidebar scroller keeps 12 px below its last item so selected Support clears the player separator. These scoped styles preserve form validation, explicit send/download actions and the right-edge scrollbar.

The last default sidebar entry opens a short form for bug reports, feature ideas and improvement suggestions. It works without an Aède login. Sending is an explicit action; the optional diagnostic can be reviewed verbatim, omitted or downloaded as JSON without sending. The draft stays in memory on delivery errors. The last 200 sanitized Phémios log entries are reused within a 64 KiB budget, with suppression and drop counts. Environment facts include app and engine versions, available OS/CPU/RAM and app-volume space, local catalogue format and size, read-only Aède connection/library summaries, and current player kind/state and music mode/rate/counters. It shares the same data projection as Diagnostics → Application status. When measured, the report includes aggregate allocations for watched local folders on the application volume and remaining system/other usage. On macOS and Linux the measurement reads file metadata only, never file contents, and keeps hard links and overlapping folders from being counted twice. It is bounded and omits the music segment if paths are unreadable, the budget expires, or filesystem usage is incompatible (for instance shared clone blocks). Other volumes and servers do not contribute. macOS uses Foundation thermal pressure, not a temperature sensor. A database responds only after a validated catalogue summary read; this is not an integrity check. Library task state is derived from an authorized task listing and is unknown when the listing is unavailable. The attachment contains the same states without task paths, identifiers or error details. Engine-side information that is unavailable stays unavailable. It never exports the database, raw server logs, names of files or tracks, paths, accounts, session keys or server addresses. The local file format is not proof of database integrity. No scan, database check or playback action is started.

## Configure without disclosing an address

### Self-hosted relay (no Cloudflare account)

Run the relay wherever you already host an HTTPS service. It reuses the same ticket handler and email provider as the optional Worker. Node binds to loopback and does not print ticket content.

1. Use Node.js 22 or newer. Copy [the template](../../support/.env.example) to a private file on that host, preferably outside the checkout. Set permissions to `600`, then enter your destination in `SUPPORT_TO`, your verified Resend sender in `SUPPORT_FROM`, and your sending key in `RESEND_API_KEY`.
2. Start it from the Phémios checkout: `node --env-file=/path/to/private/support.env support/server.mjs`. Use a service manager to keep it running and expose only `/ticket` through an existing HTTPS reverse proxy. When enabling `SUPPORT_TRUST_LOCAL_PROXY`, make the proxy overwrite `X-Support-Client-IP` with its peer address and avoid logging request bodies. Otherwise the per-client limit applies to the proxy’s address.
3. Pass only the public HTTPS URL ending in `/ticket` to the desktop build as `PHEMIOS_SUPPORT_URL`. Never include email credentials in desktop builds. A user may opt out of the diagnostic before sending.

### Without an owned domain

A Cloudflare Worker is hosted infrastructure; it does not require renting or administering a separate server. Resend's [testing sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) can be used without an owned domain for controlled tests: `SUPPORT_FROM` is `onboarding@resend.dev`, and `SUPPORT_TO` must be the email associated with the Resend account. The API key remains a Worker secret. This is a testing capability, not a production sender configuration for distribution.

For normal operation without an owned sending domain, a hosted form provider can deliver notifications using its own sender domain. [Formspree](https://help.formspree.io/articles/building-your-form/building-an-html-form/) supports verified destination emails and form-specific endpoints. That alternative is not wired into the current Resend relay: its request/receipt, attachment and anti-spam behavior needs an explicit adapter before use. Do not substitute a form-provider URL directly for `PHEMIOS_SUPPORT_URL`; the native contract requires the reviewed `/ticket` endpoint and matching ticket receipt.

### Outlook through our own Cloudflare relay

The [operator tutorial](../coding/support-outlook.md) configures the existing integrated Support form with `SUPPORT_PROVIDER=outlook` and the separate `support/wrangler.outlook.toml` template. A private ignored local TOML copy holds the operator's client/tenant and KV binding. The Node setup helper requests delegated `Mail.Send` and `offline_access`; it never asks for a mailbox password or prints a bearer/refresh token. No product dependency or App Microsoft login is added.

Refresh credentials are AES-256-GCM encrypted in Worker KV with application/authority-bound additional data; the independent encryption key and fixed mailbox addresses remain Worker secrets. In-memory access tokens are bounded by their reported expiry. Rotated refresh credentials are persisted before attempting mail delivery; failed persistence or authorization cannot falsely confirm a sent message. KV is eventually consistent, and per-isolate refresh sharing is not a global lock. A received `202` confirms provider acceptance only. There is no automatic mail retry or claim of exactly-once delivery after an uncertain response; the Resend retry-key guarantee below is specific to Resend. The self-hosted Node entry point remains the Resend setup; Outlook's documented deployment uses the KV-enabled Worker.

### Private Resend configuration

The operator can keep the three Resend bindings in one private JSON file, using [the example](../../support/resend-secrets.example.json). On macOS, the prepared file is `~/Library/Application Support/Phemios/support-resend.json`, outside the checkout. Its directory has mode `700` and the file mode `600`. This is an editable plaintext operator file, not encrypted local secret storage; never copy it into an App build or the repository. The ignore rule also excludes an accidentally copied `support-resend.json`.

This is the Phémios Worker binding format, not QuayLink's SMTP `mail.json`. Do not copy `enabled`, `smtp_*`, `sender_name` or `public_web_url` into it. QuayLink's `public_web_url` builds invitation links; Phémios Support does not need those links. Its public relay address is supplied separately as `PHEMIOS_SUPPORT_URL` after deployment, never as an additional secret in this JSON.

Fill `RESEND_API_KEY` with a dedicated sending key and `SUPPORT_TO` with the support inbox. When converting a Resend SMTP configuration, only `smtp_password` maps to `RESEND_API_KEY` and `sender_email` to `SUPPORT_FROM`; a reception address cannot be inferred from the SMTP login `resend`. Preserve the original private file before conversion. `SUPPORT_FROM` is already `onboarding@resend.dev` for controlled testing. That sender can only deliver to the email address associated with the Resend account; a verified owned domain is required to leave the testing setup. Do not reuse another project's key or import an incomplete file.

Preparing or editing this file does not configure a deployed Worker or activate sending in Phémios. Create or select the intended Cloudflare account on Workers Free, then run these commands from the Phémios checkout. Wrangler opens the account authorization in the browser; `whoami` identifies the account that will receive the deployment:

```sh
npx wrangler@4 login
npx wrangler@4 whoami
```

Deploy the existing relay and import all three secrets in the same explicit operation:

```sh
npx wrangler@4 deploy --config support/wrangler.toml --secrets-file "$HOME/Library/Application Support/Phemios/support-resend.json"
```

If prompted on the first deployment, choose a `workers.dev` subdomain. No owned domain or GitHub connection is needed for this Worker URL. Keep the HTTPS URL printed by Wrangler and append `/ticket`. The repository already declares the two rate-limit bindings and disables observability logs; no KV namespace is needed for the Resend configuration.

[Wrangler secret imports](https://developers.cloudflare.com/workers/configuration/secrets/#upload-secrets-alongside-code) accept JSON files; the deployment command passes only the file path through process arguments. It sends the file contents to Cloudflare, stores the bindings as secrets and publishes the Worker. For an already deployed Worker, `npx wrangler@4 secret bulk /path/to/private.json --config support/wrangler.toml` is also available for an explicit secret update. `npx wrangler@4 secret list --config support/wrangler.toml` lists binding names without their values.

A GET request to the deployed `/ticket` endpoint should return HTTP 405: the endpoint accepts POST only. This checks reachability, not secret validity or email delivery. In a terminal used for the native build, set `PHEMIOS_SUPPORT_URL` to that exact HTTPS `/ticket` URL, without a trailing slash or query, then use the normal `npm run tauri dev` or `npm run build:native` command. The variable is compiled into the Rust core; restarting an older binary or setting a Vite variable does not configure it. Preserve this public URL in subsequent build environments too. Submit a controlled test through the App Support form and check the fixed inbox; the UI receipt confirms provider acceptance only.

The public relay URL remains the only desktop build setting. This JSON is for the Worker import; the optional self-hosted Node relay continues to use its existing private `.env` file.

### Optional Cloudflare Worker

The default Worker configuration uses Resend. The Outlook configuration above uses Microsoft Graph instead.

1. Provision a Cloudflare Worker with the reviewed files in `support/` and a Resend account with a verified sender/domain. Add **encrypted secrets** in the Cloudflare dashboard or via the interactive `wrangler secret put` commands: `SUPPORT_TO` (your private inbox), `SUPPORT_FROM` (the approved sender) and `RESEND_API_KEY`. Do not put their values in source or pass them as shell arguments. No credentials are needed in Phémios.
2. The desktop HTTP adapter does not require browser CORS. Configure an email quota as appropriate for public release. Worker limits are best effort per Cloudflare location; they are not a hard global cap.
3. The only build variable is the public HTTPS Worker URL ending in `/ticket`: use `PHEMIOS_SUPPORT_URL` for the desktop Rust build. Never use a Vite variable for the email address or API key. If no relay is configured, the form does not offer to send but still allows diagnostic download. Native support commands require a fresh desktop build.
4. After deployment, check a controlled submission to the operator's inbox. The App shows a receipt only after the relay confirms provider acceptance. An unchanged retry retains its ticket identifier; Resend deduplicates it for 24 hours. The Worker stores no tickets and returns no provider internals to the caller. The email itself is retained by the provider and inbox like ordinary email.

Both relay options confirm email-provider acceptance, not final inbox delivery.

The TypeScript client uses a JSON POST without cookies or browser credentials. The native client accepts only its build-time public HTTPS destination, with no redirects or private-address DNS results. The relay validates bounded input, always sends to the fixed secret recipient and uses plain-text email. Optional reply address becomes Reply-To only.
