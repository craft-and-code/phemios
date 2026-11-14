# Questions and troubleshooting

## An album is missing after synchronization

Synchronization reads the existing catalogue. Check the source and mounted folder, run a scan, wait for its result, then synchronize. The Aède server App and Phémios can use separate data profiles: verify the actual address. Show all also checks whether a filter is hiding an album.

## Artwork is visible but playback is unavailable

The image may be cached while its server or folder is unavailable. Check connection, edition origin and source file availability. A missing-album discography suggestion is not a present file.

## Artwork or a biography is missing

Check service keys and request the appropriate enrichment in External sources. External identity or provider links may be absent. Retrying a missing image is different from scanning or updating the application.

## A radio station will not start

A station listing does not guarantee a live compatible stream. Try another station and check the HTTPS filter. Radio search and listening do not need an Aède server; favourites belong to an account. Errors distinguish expired searches from interrupted streams.

## Lyrics do not follow the music

Only timestamped lyrics can synchronize. Use arrows for untimed text. Request retrieval explicitly when offered, then check any reported error. LRCLIB retrieval needs no API key. Phémios does not invent synchronization timestamps.

## Where can I learn more?

Diagnostic exposes library checks provided by the engine. Statistics describes your catalogue and can export CSV. Encyclopedia offers reference entries and Wikipedia searches; saved articles are private per account. Earned trophies remain unlocked.

For commands, accounts, formats or server errors, read [Aède](https://craft-and-code.github.io/aede/docs/en/index.html). For audio measures, read [FlacCompagnon](https://craft-and-code.github.io/FlacCompagnon/). Explore controls without changing your library in [Storybook](../../components/index.html). [Rustdoc](../../rust/phemios_core/index.html) and [TypeScript contracts](../../typescript/index.html) are for developers.

Articles with multiple sections include a contents list. A floating up arrow returns to the beginning of the article, including saved biographies.

## Library diagnostic reports

**Diagnostic** opens an overview with **Library health** and **Credit coverage**. Follow **View report** to open either report, then use its return link to reach the overview. Each report retains its own filters/paging; no top-level buttons switch the content in place. Credit coverage distinguishes missing identity, work to perform, completed empty answers, credited results and sources requiring review. Updating and restarting an older engine may be necessary.

**Library artwork** lists missing label logos and missing artist logos, backgrounds, banners and portraits for the selected library. The report checks files already present. An administrator can search for or import a label logo from this report.

## Application diagnostics

**Diagnostic → Application status** shows the Phémios and Aède versions, the latest synchronization and the latest 200 technical events. Turn off Show live to freeze the text while recording continues. Copy text copies the visible journal. Export diagnostics opens a save dialog for the retained JSON report. Clear the journal removes only diagnostic records.

The journal stays on this computer across restarts, bounded to three 512 KiB files. Nothing is uploaded automatically. Credentials, titles, private paths and request contents are excluded. Warnings identify incomplete records or another instance owning the journal. An older Phémios build needs rebuilding and restarting to provide these commands.

## Contact support

Open **Support** at the bottom of the sidebar. Enter a subject and the steps to reproduce the issue. A reply address is optional. You can review, omit or download the diagnostic before sending. An accepted ticket displays a reference number. When no relay is configured, the diagnostic remains downloadable.
