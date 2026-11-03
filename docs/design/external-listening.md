# Client-declared external listening

The library provider owns one collector for radio and podcasts. It survives navigation away from Home and reuses the existing media state callbacks and monotonic parental-consumption clock. No decoder or second media element is introduced.

## Authority and identity

The exact source and immutable login object are captured synchronously during explicit Play, before network preparation. A view/source change never reassigns an existing external stream to another account. Replacing or removing that login retires its clock and unsent evidence; late capability, hash and write replies cannot publish errors or evidence for its successor.

Radio keys are station UUIDs. Podcast keys are the SHA-256 of the canonical subscription feed URL; the URL and episode identifier remain client-side. A changed episode gets a distinct opaque event ID while episodes of one feed share its totals key. Display labels are stripped of control characters and bounded to 512 UTF-8 bytes.

Collection requires a user/admin session and Aède's optional external_listening_v1 capability. Shared source/login capability discovery is reused. An older engine receives no external-listening POST and does not prevent ordinary external playback.

## Observed time

Only the media's playing state advances the counter. Connecting, waiting, pause, seek and terminal transitions stop it. Podcast seeking and seek completion feed the same existing media-state callback. Media positions and duration metadata never contribute elapsed time, so skipping ahead does not manufacture listening time.

Reports explicitly remain client declarations. They are separate from acknowledged Aède catalogue playback and never claim decoded-frame or physical-output verification. The response must retain both accepted:true and client_declared:true.

## Cumulative delivery

One event retains its original source/login, ID, start timestamp, group and label. Reports contain cumulative milliseconds, allowing Aède to apply only a new positive delta even if a committed reply was lost. Pending reports for one ID coalesce while a request is in flight. The active counter continues independently.

The collector batches every 30 seconds and samples on pause, stalls, selection changes, Stop and disposal. It serializes requests and retains at most 32 pending events in memory. A current-owner failure retains the same evidence for retry and moves it behind other events; one failure ends that flush to avoid flooding an unavailable engine. Retired-owner failures cannot block successor evidence.

Long sessions rotate after 23 hours, below the server's 24-hour cumulative and retry horizon. Expired unsent evidence is discarded with visible feedback. Queue saturation is also visible; it never blocks audio playback. No client journal or credential is persisted.

## Lifecycle and feedback

Page hide, unload and freeze suspend and sample the clock; page show/resume restarts only the retained current-owner playback. The Web transport sets fetch keepalive only on the bounded idempotent external-listening POST. Provider cleanup also samples and attempts a final flush. Page dismissal or an abrupt process exit can still interrupt an unacknowledged update; the last batch is not guaranteed.

The shared library exposes externalListening.error(), pending(), retry() and flush(). Its reported() accessor changes only after a current-owner cumulative report is accepted, carrying that exact scope and a revision; Home can refresh the matching source without a second tracker. Current-owner errors also use the existing library reporter. Home can present this feedback independently of its catalogue-statistics reads.

Behavioral coverage is in src/home/external-listening.test.ts, with media seek integration in src/podcasts/playback.test.ts and Web dismissal behavior in src/web/session.test.ts.
