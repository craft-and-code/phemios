# Private calendar subscriptions

Home's Events widget is a read-only view of explicitly selected iCalendar subscriptions. Its layout/visibility reuse the existing account-synchronized dashboard registry. Native subscription links and event text remain separate from Aède's music catalogue, annotations and interface preference backups. There is no OAuth, CalDAV editing, EventKit access or automatic account discovery in this implementation.

## Sources and privacy

The user supplies a named HTTPS ICS subscription (a `webcal://` link is normalized to HTTPS). Provider configuration remains explicit: [Google Calendar's secret iCal address](https://support.google.com/calendar/answer/37648), [Outlook calendar publishing](https://support.microsoft.com/en-us/outlook/share-your-calendar-in-outlook-on-the-web), or a deliberately shared Apple/iCloud subscription link. An organization may disable publishing. Phémios does not make a calendar public or change provider permissions. A link may grant calendar access to whoever holds it; do not publish it with project examples or diagnostics.

At most eight named subscriptions are stored using the existing protected native private-document writer. The native client selects the exact source/authority/immutable account, including process-generation checks. Names are at most 120 UTF-8 bytes and links 2,048 bytes. The stored document is bounded to 32 KiB. URLs never return in source-list responses; only opaque integer selectors and names do. They are not written to localStorage, Aède client preferences, public caches or portable account backups. Unix private files retain mode 0600 and the existing directory policy. Removing a subscription preserves unrelated records. Corrupt/oversized private objects are refused without repair.

The `calendar_subscriptions` bridge capability advertises `calendar_sources` and `calendar_feed`. Addition/removal use the existing exact-session private-write admission; auditors may only read their own retained selections. Feed access resolves a retained native selector rather than fetching an arbitrary webview URL. Identity replacement retires pending native replies and worker results.

## Network and parsing

A selected feed is fetched only while its configured widget is visible, on opening, manual refresh or a fifteen-minute refresh. Ordinary unconfigured Home navigation makes no calendar-provider request. Hiding the widget or changing owner stops admission and terminates pending parse work; an already-dispatched HTTPS operation remains bounded by its fifteen-second timeout.

The feed client reuses the existing public-address/DNS admission policy. It has no Aède headers, cookies or proxy, admits only HTTPS and refuses redirects, local/private addresses and URL credentials. Reads are bounded to four MiB. It follows no event attachments, descriptions, meeting links, HTML or remote timezone resources.

`ical.js` 2.2.1 (MPL-2.0, no runtime dependencies) supplies RFC 5545 dates, VTIMEZONE, recurrence rules, exclusions and moved/range exceptions. Each subscription is parsed in its own terminable worker with a three-second deadline. The worker registers only timezone definitions supplied by that document; an undeclared named timezone is an explicit source error rather than a guessed local time. Floating dates follow the local civil clock, and date-only events retain their all-day meaning.

The view covers the next rolling 31 days, including ongoing events. It accepts at most 10,000 VEVENT components, expands at most 20,000 historical recurrence steps and retains the first 100 ordered occurrences per subscription. Exhaustion, orphan exceptions and truncation are labelled partial, never full success. A very old dense recurrence can exhaust this budget before reaching the current period. Cancelled exceptions may omit DTSTART; the recurrence identity supplies only the non-rendered placeholder needed by the library's exception resolver. Both exact and THISANDFUTURE cancellations remain invisible. One failed source does not erase successfully read sources.

## Presentation and acceptance

Events display passive title, calendar, location, date/time and all-day indication. Empty configured feeds, unconfigured state, missing native capability, failures and partial results are distinct. The configuration dialog uses the native top layer, retains failed drafts, clears an admitted URL and keeps focus inside after removal. Closing or changing account retires the dialog.

Tests cover private-store roundtrips/isolation/read-only roles, HTTPS address refusal, recurring exclusions/moves/cancellation, all-day and supplied/missing timezones, bounded expansion, owner replacement and hidden-widget cancellation. Storybook mounts real presentation with fictional occurrences and no provider/account access. Source checks do not establish successful provider-account configuration or native window execution in an installed App; these require the next explicitly requested native build.
