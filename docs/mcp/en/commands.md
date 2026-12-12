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

The selected source/account returns exact unqualified references with titles and details. Reuse a returned `reference` for playback or annotation under the same source/account; do not reconstruct it from the title or a file path. Kinds are `artists`, `albums`, `tracks`, `collections`, `works`, `recordings` and `release_groups`, subject to Aède's capabilities. Collections also return their `id` and the `route` to pass to `navigate`. Open the route while its source is active. Use the `collection:…` reference with `phemios_control` to play it, with `queue/append` to add it to the queue, or with `annotation` and `loved` to update its favourite state. These actions use the current account’s selection and permissions. Follow `next_offset` until null: pages have at most 50 items and may be shortened by the response byte limit.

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

## File-tag editor

Sign in to Phémios with an **administrator account** for the selected source. This applies to inspection, embedded pictures and drafts. Personal labels set through `annotation` belong to the account and are separate from file metadata.

```json
{ "command": { "type": "file_tags", "operation": "add", "references": ["track:exact-reference"] } }
```

```json
{
  "command": {
    "type": "file_tags",
    "operation": "stage",
    "edits": [
      { "reference": "track:exact-reference", "field": "genre", "values": ["Rock", "Metal"] }
    ]
  }
}
```

Use `values: []` to stage a field removal. The editor shares drafts with the Phémios window and binds them to the selected source and account. Use exact returned references. The operations cover catalogue files, including supported videos stored alongside albums.

- **`add`, `import`**. `add` takes track or video `references`. `import` takes the `reference` of an album, artist or label and uses the original catalogue selection, including adjacent videos. Use `include_excluded` with a Boolean `enabled` to control whether import includes excluded files.
- **`status`, `list`, `fields`**. `status` reports draft and review state. `list` returns files and their selection with `offset` and `limit`. Oversized rows have `compact: true`. `fields` takes a file `reference` and an optional exact `field`. With a field, follow `next_offset` and reconstruct values by `version`, `index`, and `part`.
- **`select`, `remove`, `reorder`, `number`, `play`**. `select` takes the selected `references`, or `[]` to empty the selection. `remove` drops references from the editor. `reorder` takes all references in the desired order. `number` numbers the selected files starting at `first` (1 by default). `play` uses the same play/pause/resume action as the cover of the specified `reference`.
- **`stage`, `restore`, `discard`, `verify`**. `stage` prepares the changes supplied in `edits`. `restore` undoes a `field` for one `reference`. `discard` clears all changes for the supplied `references`. `verify` rereads the selected files.
- **`pictures`, `picture`**. `pictures` lists embedded artwork for one track (`reference`) or a group of tracks (`references`). Results give the picture type (`role`), format, size and the containing track’s `reference`. `picture` takes that `reference`, the `id` and the `role` and returns original bytes as hexadecimal in `encoded`. Start at `offset: 0` and follow `next_offset` to `null`. Offset is measured in bytes here. Starting another image at zero replaces the previous transfer.
- **`musicbrainz`, `analyze`**. `musicbrainz` takes the exact release `id` and proposes tags for selected tracks. `analyze` takes a file `reference` for acoustic identification. Read `recordings`, use `choose_recording` with a returned `id`, then read `editions`. `more_editions` loads the provider’s next page. Use `choose_edition` with its `id`, `positions` and `choose_position` with the returned `position` when needed, then `propose` to stage the proposal. The same provider requirements as in Phémios apply.
- **`review`, `cancel_review`**. `review` opens the editor in Phémios, rereads the files and prepares the original/proposed comparison. `cancel_review` closes the comparison and retains the drafts.

Long operations such as `verify`, `analyze` and `review` start in the background. Read `status` for `busy`, `error` and `review_open`. An `accepted` response confirms the start.

```json
{ "command": { "type": "file_tags", "operation": "review" } }
```

**Confirm every batch in Phémios.** For the primary administrator, confirmation is sufficient. For every other administrator, Phémios asks for the primary administrator’s password for each batch, and Aède verifies it at write time. Enter it only in the application’s review dialog. MCP accepts neither passwords nor confirmation and cannot write file tags. Embedded artwork access is read-only.

## Moods

Open `#/moods` with `navigate`, then use the `moods` command type. `list` returns IDs, criteria, colours and track counts, including for empty moods. `show_empty` displays those in Phémios.

- `open` takes an `id` and a page `offset` (0, 50, 100…). `tracks` reads tracks and match reasons on the open page. When `next_offset` reaches the next page, use `open` to show that page first. `play` plays the open mood.
- `set` creates a mood with a `name` and `tags` and/or `genres` criteria. With an existing `id`, omitted fields retain their current values.
- `set_colour` takes an `id` and a `colour` in `#RRGGBB` or `null` to restore the default. This also applies to tempo and spectrum moods, whose acoustic criteria are fixed.
- `status` reports audio coverage and extraction state. On compatible sources, administrators can use `extract`, `stop_extraction` and `retry_tracking`.

```json
{ "command": { "type": "moods", "operation": "list", "offset": 0, "limit": 20 } }
```

## Artist galleries and original album covers

Open an artist or album page with `navigate`, for example `#/artist/artist%3Aexact-reference` or `#/album/release%3Aexact-reference`. URL-encode the reference segment. A search reference without a source qualifier opens in the selected source. `open_artwork` opens the artist-folder gallery or the album cover. After the original loads, `original_details` shows its dimensions, format and file size.

```json
{ "command": { "type": "open_artwork" } }
```

```json
{ "command": { "type": "image_viewer", "operation": "status" } }
```

The viewer also accepts `select` with a one-based `image` number, `previous`, `next`, `play`, `pause` and `close`. Use `capabilities` to inspect controllers available in the current view. An album on the artist page links to its own cover. Use `file_tags/picture` to retrieve bytes embedded in a track.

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

## Features available in the application

Phémios also provides collection creation and editing, Listen Later, radio favourites, podcast subscription changes, and CD/DVD selection or ejection in its own interface. Use `podcast/subscriptions` to read existing subscriptions through MCP.
