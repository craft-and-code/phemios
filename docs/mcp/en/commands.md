# Commands and examples

These are MCP tool arguments. References, episodes and receivers must come from your own library or discovery results; the examples identify no real device.

## Inspect and play

Status exposes `account_changing` during account transitions. While the current account remains admitted, status and application capabilities stay readable without extending idle time; other commands wait until the transition ends. After logout, the usual authentication requirement applies.

With `phemios_control`:

```json
{ "action": "status" }
```

```json
{ "action": "play", "query": "Exact album name" }
```

Album lookup requires exactly one visible match. `next`/`previous` refuse podcasts and standalone radios without queue navigation, and standalone videos at their bounds, instead of acknowledging an unchanged player. Queued videos retain normal queue navigation. `pause`, `resume`, `next`, `previous` and `stop` use Phémios transport. The following commands use `phemios_application`.

## Search the catalogue efficiently

```json
{ "command": { "type": "search", "kind": "albums", "query": "Example", "offset": 0, "limit": 20 } }
```

The selected source/account returns exact unqualified references with titles and details. Reuse a returned `reference` for playback or annotation under the same source/account; do not reconstruct it from the title or a file path. Kinds are `artists`, `albums`, `tracks`, `collections`, `works`, `recordings` and `release_groups`, subject to Aède's capabilities. Collections return their `id`. Follow `next_offset` until null: pages have at most 50 items and may be shortened by the response byte limit.

One search followed by the requested action replaces repeated CLI help/catalogue requests. It neither changes the visible filters nor starts playback or external enrichment. After updating the companion, reconnect the assistant client if it still exposes old tool schemas.

Radio status uses its own listening clock, volume and error, without a finite duration. Podcast/video clocks use milliseconds. Pause interrupts connecting radio/podcast media too. MTV uses its dedicated commands below; generic transport refuses it rather than changing a retained album.

## Navigation and filters

```json
{ "command": { "type": "capabilities" } }
```

```json
{ "command": { "type": "navigate", "route": "#/albums" } }
```

```json
{
  "command": {
    "type": "filters",
    "values": { "query": "Metallica", "display": "grid", "recent": false }
  }
}
```

Filter-capable views accept search text, genre, year and recent additions. Year `0` restores the full range. Presentations are `grid`, `list`, `cover-flow` where supported. Sorting accepts `title`, or `date` in Albums; `reverse` changes direction. Incompatible options remain errors. Empty `display` or `sort` values are rejected before any change; an empty search or genre can clear that filter.

## Queue, volume and position

```json
{ "command": { "type": "queue", "operation": "list", "offset": 0, "limit": 20 } }
```

```json
{ "command": { "type": "queue", "operation": "append", "reference": "release:exact-reference" } }
```

`play` and `remove` take the returned `occurrence` identifier, distinguishing duplicate appearances of one track. `clear` uses the App’s normal queue clearing. Bounded pages provide `next_offset` for continuation.

```json
{ "command": { "type": "volume", "value": 0.35 } }
```

```json
{ "command": { "type": "seek", "position_ms": 90000 } }
```

Volume ranges from 0 to 1; positions use milliseconds. Live radio cannot seek. Video/podcast seeking requires ready media with a known positive duration; out-of-range positions are refused instead of clamped or silently ignored.

## Favourites, ratings, notes and preferences

```json
{ "command": { "type": "annotation", "reference": "release:exact-reference", "loved": true } }
```

The same command accepts `rating` from 1 to 5, `note` and `tags`. `clear_rating` and `clear_note` explicitly remove those values. Only requested fields change; the selected account’s interface receives Aède’s confirmed reply.

```json
{ "command": { "type": "preference", "key": "appearance" } }
```

Without `value`, the command reads the current preference. With `value`, it validates and saves the complete selected setting. Allowed keys cover appearance, navigation, Home, shortcuts, audio and specific displays; secret keys are not accepted.

```json
{ "command": { "type": "preference", "key": "duration", "value": true } }
```

## Radio, podcasts and MTV

```json
{ "command": { "type": "radio", "operation": "search", "query": "Jazz", "offset": 0, "limit": 20 } }
```

Then choose an exact returned UUID with `operation: "play"` and `uuid`. `pause`, `resume`, `stop` reuse the radio player.

```json
{ "command": { "type": "podcast", "operation": "subscriptions" } }
```

`episodes` takes a `feed` URL with `offset` and `limit`. `play` takes that feed and an `episode` identifier, defaulting to its first episode when omitted. Normal Phémios feed validation remains in force.

```json
{ "command": { "type": "mtv", "operation": "catalogue" } }
```

`select` accepts a catalogue `channel` and/or `year`; `year: 0` clears the year filter. `play`, `pause`, `stop` retain the existing player. `volume` takes `value` from 0 to 1; `seek` takes `position_ms` after the current clip is confirmed. Starting media uses normal handoff to avoid overlapping outputs.

## AirPlay and Chromecast

```json
{ "command": { "type": "television", "operation": "discover", "protocol": "chromecast" } }
```

For Chromecast, `inspect` takes the exact discovered `device`. Verify the receiver, then `start` uses the same device with `recognized: true`. `replace: true` explicitly replaces existing playback; never add it without your authorization.

For AirPlay, `start` accepts `content: "audio"` or `"video"`. The `replace` option is Chromecast-only and is rejected for AirPlay. Discover AirPlay receivers, then select and pair one in Phémios before `start`; MCP never opens the macOS picker or enters a pairing code. Video shares the dedicated Playback window while main navigation stays independent. `status` reads the share and `stop` ends it. macOS permissions and physical acceptance remain those of Phémios.
