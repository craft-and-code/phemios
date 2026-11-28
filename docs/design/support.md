# Support tickets

The last default sidebar entry opens a short form for bug reports, feature ideas and improvement suggestions. It works without an Aède login. Sending is an explicit action; the optional diagnostic can be reviewed verbatim, omitted or downloaded as JSON without sending. The draft stays in memory on delivery errors. The last 200 sanitized Phémios log entries are reused within a 64 KiB budget, with suppression and drop counts. Environment facts include app and engine versions, available OS/CPU/RAM and app-volume space, local catalogue format and size, read-only Aède connection/library summaries, and current player kind/state and music mode/rate/counters. It shares the same data projection as Diagnostics → Application status. When measured, the report includes aggregate allocations for watched local folders on the application volume and remaining system/other usage. On macOS and Linux the measurement reads file metadata only, never file contents, and keeps hard links and overlapping folders from being counted twice. It is bounded and omits the music segment if paths are unreadable, the budget expires, or filesystem usage is incompatible (for instance shared clone blocks). Other volumes and servers do not contribute. macOS uses Foundation thermal pressure, not a temperature sensor. A database responds only after a validated catalogue summary read; this is not an integrity check. Library task state is derived from an authorized task listing and is unknown when the listing is unavailable. The attachment contains the same states without task paths, identifiers or error details. Engine-side information that is unavailable stays unavailable. It never exports the database, raw server logs, names of files or tracks, paths, accounts, session keys or server addresses. The local file format is not proof of database integrity. No scan, database check or playback action is started.

## Configure without disclosing an address

### Self-hosted relay (no Cloudflare account)

Run the relay wherever you already host an HTTPS service. It reuses the same ticket handler and email provider as the optional Worker. Node binds to loopback and does not print ticket content.

1. Use Node.js 22 or newer. Copy [the template](../../support/.env.example) to a private file on that host, preferably outside the checkout. Set permissions to `600`, then enter your destination in `SUPPORT_TO`, your verified Resend sender in `SUPPORT_FROM`, and your sending key in `RESEND_API_KEY`.
2. Start it from the Phémios checkout: `node --env-file=/path/to/private/support.env support/server.mjs`. Use a service manager to keep it running and expose only `/ticket` through an existing HTTPS reverse proxy. When enabling `SUPPORT_TRUST_LOCAL_PROXY`, make the proxy overwrite `X-Support-Client-IP` with its peer address and avoid logging request bodies. Otherwise the per-client limit applies to the proxy’s address.
3. Pass only the public HTTPS URL ending in `/ticket` to the desktop build as `PHEMIOS_SUPPORT_URL`. Never include email credentials in desktop builds. A user may opt out of the diagnostic before sending.

### Optional Cloudflare Worker

Cloudflare hosts the relay; the current implementation still uses Resend to send email.

1. Provision a Cloudflare Worker with the reviewed files in `support/` and a Resend account with a verified sender/domain. Add **encrypted secrets** in the Cloudflare dashboard or via the interactive `wrangler secret put` commands: `SUPPORT_TO` (your private inbox), `SUPPORT_FROM` (the approved sender) and `RESEND_API_KEY`. Do not put their values in source or pass them as shell arguments. No credentials are needed in Phémios.
2. The desktop HTTP adapter does not require browser CORS. Configure an email quota as appropriate for public release. Worker limits are best effort per Cloudflare location; they are not a hard global cap.
3. The only build variable is the public HTTPS Worker URL ending in `/ticket`: use `PHEMIOS_SUPPORT_URL` for the desktop Rust build. Never use a Vite variable for the email address or API key. If no relay is configured, the form does not offer to send but still allows diagnostic download. Native support commands require a fresh desktop build.
4. After deployment, check a controlled submission to the operator's inbox. The App shows a receipt only after the relay confirms provider acceptance. An unchanged retry retains its ticket identifier; Resend deduplicates it for 24 hours. The Worker stores no tickets and returns no provider internals to the caller. The email itself is retained by the provider and inbox like ordinary email.

Both relay options confirm email-provider acceptance, not final inbox delivery.

The TypeScript client uses a JSON POST without cookies or browser credentials. The native client accepts only its build-time public HTTPS destination, with no redirects or private-address DNS results. The relay validates bounded input, always sends to the fixed secret recipient and uses plain-text email. Optional reply address becomes Reply-To only.
