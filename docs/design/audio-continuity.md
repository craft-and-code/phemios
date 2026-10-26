# Native PCM continuity and resource boundaries

Phémios consumes Aède PCM through a fixed-capacity ring. CPAL owns its consumer; the socket actor or DSP crossfade mixer owns its producer. The device callback performs no allocation, lock, network operation, logging or thread join. Audio format selection remains explicit and limited to supported mono/stereo output at 8–192 kHz.

## Scheduling reserve and consumption evidence

The output ring retains its existing half-second capacity: `rate / 2` stereo frames, or `4 * rate` payload bytes (32,000 at 8 kHz, 192,000 at 48 kHz and 768,000 at 192 kHz). Startup, a reset and recovery after starvation wait for a 100 ms reserve inside that ring. This is a sample-rate-derived scheduling policy, not a larger allocation or a guarantee against arbitrary host stalls. A known completed source drains even when shorter than the reserve. The DSP mixer marks completion only after the queue has no successor; individual crossfade boundaries retain continuous output.

Held PCM, pause silence, starvation silence and discarded prefetch never advance the consumed clock or listening history. User pause/seek signals remain checked per frame. Existing 5 ms transport ramps apply to pause and resumed PCM; the reserve never changes the PCM spectrum calculation or user's gain.

Each callback publishes all its consumed frames before acknowledging a reset. The reset swaps that complete old-epoch count, discards the old ring and restarts the reserve. This prevents a callback-local count from being omitted from the old visit and later added to the new epoch. Reset polling occurs once per callback, after its output block; reset completion can therefore await the remaining block duration and the stop ramp. The existing one-second reset deadline remains an explicit failure boundary.

The additive native snapshot field `underrun_frames` counts intended output frames lost to an empty ring and the reserve hold that follows that starvation. Initial startup, reset reserve, user pause and known EOF drain are excluded. The count resets when a new output opens and spans all voices of a continuous DSP output. It measures callback starvation/recovery silence, not acoustic defects, operating-system mixer behavior or physical device failures. The frontend does not add a settings control or fabricate an audible-health guarantee from it.

## Native output notifications

CPAL's [`DeviceChanged` contract](https://github.com/RustAudio/cpal/blob/v0.18.1/src/error.rs#L15-L17) means the backend has automatically rerouted an active stream. Phémios continues supplying that stream rather than treating the notification as a fatal failure. The pinned CPAL 0.18.1 source documents the same behavior. Other error kinds retain the existing fatal policy, including actual device unavailability, invalidated configuration and backend failures. A later successful reroute never clears a preceding fatal flag.

The error callback classifies the copied error kind and, for fatal events, performs one atomic store. It introduces no thread, allocation, mutex, logging or error-string formatting. No additional fault-kind publication is required for this narrow correction. Synthetic callback tests cover continued consumption after the reroute notification and retained failures; they do not establish a physical route switch. This inherited classification defect is not identified as the cause of the separately observed QA failure, whose actual CPAL error kind was discarded.

## History confirmation stays outside active production

After an outgoing contribution is fully consumed, `Source::retire` requests stop on its existing socket worker and polls its completion without joining a running thread. Delayed history confirmation therefore does not block production of the active next voice. Cancelling an inaudible preload follows this same retirement route; that preload cannot become the audible track identity.

The mixer owns at most one current voice, one incoming voice and one retiring voice. It does not open a further preload while the retirement slot is occupied. This explicit budget prevents a queue of very short tracks from accumulating live sockets and workers. A successor shorter than a stalled preceding confirmation can still finish before another preload is admitted, so that later boundary may wait. Final Stop/Seek/output replacement still await confirmation, with the existing bounded socket/history deadlines. No seamless arbitrary sequence is promised under unavailable or delayed history storage.

The mixer publishes its final consumed contribution before a release stop request; the socket worker acquires that request before reading the final count. A terminal worker failure remains an error across repeated retirement/cleanup calls. Cleanup cannot reinterpret a consumed failed JoinHandle as successful history confirmation.

The authenticated Tungstenite transport explicitly uses a 4 KiB read buffer, immediate writes and a 64 KiB write cap. Both complete messages and individual frames remain limited to 32 KiB; fragmentation cannot evade the message cap. TCP connect attempts stay limited to eight addresses with 3 s per attempt, reads to 5 s during handshake then 20 ms during streaming, and writes to 2 s. These are individual operation deadlines, not one cumulative end-to-end deadline. Native certificate roots remain enabled for remote WSS; owned-server WSS retains its exact certificate connector.

PCM messages remain limited to 32 KiB. Canonical stereo expansion holds at most 8,192 frames per mono message; each source channel has four packet slots and at most one pending packet. A voice's frame deque is polled only below 16,384 frames and can exceed that threshold by at most one packet. Neither path decodes or retains a complete track. The ring reserve and retirement changes introduce no extra PCM store, thread or dependency. These are logical payload bounds; socket buffers, container spare capacity, CPAL and WebView memory remain separate from total process RSS.

`output.rs` keeps device discovery, format dispatch and callback ownership together; `crossfade_source.rs` keeps the lifecycle of one authenticated socket worker together. Their small exceptions to the usual 250-line guideline preserve one coherent owner while numerical transport, mixing, spectrum and feedback policies remain separate modules.

## Verification and profiling

Behavioral coverage preserves the existing output/mute/RMS/pause/seek/crossfade tests and adds reset accounting, startup/reset reserve retention, starvation recovery with complete held-frame counts, short EOF draining and virtual producer stalls at 8/48/192 kHz. Local mock WebSocket tests deliberately hold a saved-history response while active production progresses, check that repeated retirement polls retain the same worker, retain later history errors across cleanup, and compare final stop counts with PCM consumed after the preceding ACK. Loopback socket regressions also exercise the exact 32 KiB boundary and its rejection at 32 KiB + 1, both as single frames and fragmented messages, plus retained authentication, buffer/deadline configuration and Ping/Pong/Text exchange. HTTPS/WSS fixtures reject untrusted and wrong-pin identities and accept the owned identity. These checks do not open a physical output.

The separate `core/examples/audio_callback_profile.rs` harness includes the existing callback and filter-bank source; it has no independent algorithm copy and is excluded from behavioral test builds. Run from the repository:

```sh
cargo run --release -p phemios-core --example audio_callback_profile
```

On the development macOS host, a first optimized synthetic run of 30 seconds of stereo input in 256-frame blocks measured 85.287 ms callback wall time at 48 kHz (0.284% of source duration) and 341.466 ms at 192 kHz (1.138%). Independently measured spectrum-bank times were 80.321 ms and 351.062 ms; separate-run scheduling noise prevents treating their difference as exact remaining callback cost. The sampled maximum callbacks were 34.625 µs and 87.750 µs against 5,333 µs and 1,333 µs block periods. These are bounded synthetic host observations, not operating-system scheduling guarantees, whole-app CPU benchmarks or physical audio acceptance.

The extracted example was also run while native builds and behavioral checks were active. That observation measured 261.894 ms at 48 kHz (0.873% of source duration) and 925.151 ms at 192 kHz (3.084%); spectrum-only observations were 229.996 ms and 924.788 ms. Maximum observed callback intervals were 11.670 ms and 15.307 ms, exceeding those block periods. These wall-time observations include any scheduling interruptions and do not isolate the exact cause of each outlier. The earlier hot-block profile and this half-second-ring harness are useful bounded workload observations, not a before/after performance comparison. They demonstrate why a fast arithmetic average cannot guarantee device deadlines under host load.

The fixed 24-band stereo mathematics remains unchanged: no decimation, reduced band count or asynchronous display worker is introduced from this evidence. The profile harness reports timings rather than enforcing fragile wall-time test thresholds. Minimum-toolchain execution, other platforms, digital-output capture and acoustic acceptance remain separate work. Multi-track unprocessed queues now retain the continuous output described below; single-track and CD routes remain separate.

## Remote timing and source lifecycle

Remote duration, source offset and ordinary reset milliseconds must fit the mixer's rate multiplication in `u64` before admission. Epoch/frame counters retain their own unsigned domain; zero rates are refused. This follows representable arithmetic rather than a new arbitrary track-duration policy.

Initial nonzero-position seek arms the same twelve-second confirmation deadline as later seeks. Once Stop has been sent, in-flight format/PCM/EOF cannot revive a visit, clear its deadline or fail against intentionally discarded audio; saved/error/close handling remains active. Missing history confirmation remains an error, and repeated cleanup retains genuine worker failures. Real local WebSocket fixtures cover withheld resets, delayed format/EOF, valid saved replies and actual history failures independently of physical output.

## Continuous queues and policy selection

Multi-track Aède queues retain one continuous output even without DSP; single-track unprocessed, CD and HQPlayer routes remain separate. Captured source policy requests `normalize:off` without effects and album normalization with DSP. Stored fade or later fade commands cannot enable overlap outside DSP. Already audible/prepared voices keep their captured policy; requested changes apply to future preparation without freezing/reconnecting the current visit or inventing another listen. Incompatible policies never overlap. The output panel describes this deferred behavior.

Preloading remains bounded by the existing channel/frame and one-retirement-slot budgets. Failed speculative sources are excluded from overlap and report only after the current queued output drains. Before promotion/error publication, membership is rechecked; completed-output state is cleared when a successor is admitted. A scheduled incoming voice is no longer speculative and propagates failure immediately instead of stalling an active mix.

Retirement/cleanup classifies an unplayed visit by absent scheduled start and zero supplied frames, after still retiring/joining the original worker. Cancellation therefore does not depend on whether the mixer observed its error packet before the worker failed. Supplied/scheduled visits retain strict failure and history-confirmation handling. Real WebSocket regressions cover errors both before and after mixer observation, removed successors, active overlaps and proper cleanup.

Retaining output removes per-track teardown as a possible transition artifact source. It does not change source samples, insert a no-DSP fade, prove the cause of a reported crack, or guarantee device scheduling. Discontinuities already present at file boundaries remain audible. Physical gapless/Danzig transition acceptance, other platforms and sustained host load remain separate checks. [Client hardening](../coding/hardening.md#queue-and-audio) covers account/profile outcomes and gesture lifetimes; [current state](../coding/current-state.md) records verified scope.

## Shared implementation

The catalogue-independent foundation lives in Aède's `aede-audio` crate. Phémios imports its bounded ring and callback transition/reserve policy; convex crossfade mathematics lives in the existing `aede-dsp::mix`. Authenticated PCM ownership, occurrence history, preloading and device/UI measurements remain in this client. Aède remains responsible for source normalization and format processing, so this reuse adds no second normalization stage.

Native development and build entry points query the latest published stable Aède release, resolve its tag to a commit, and automatically update the workspace's shared-audio revision and lockfile before fetching dependencies. GitHub workflows resolve once and pass the exact selection to all platforms. The bundled engine builds from the same clean cached source, with the actual Cargo compilation retaining `--locked --offline`. Old binary caches, sibling checkouts and arbitrary `PHEMIOS_AEDE_BINARY`/`PHEMIOS_AEDE_SOURCE` overrides cannot substitute another DSP. Source preparation needs network access and fails explicitly rather than retaining an older source silently. The last selected revision is recorded in `.audio-source/selection.json`, build logs and the embedded version metadata. Direct Cargo checks use the existing lock unless preparation is run first. Library checks do not imply an App rebuild or physical output acceptance.

## Playback status presentation

The footer, track views and active queue occurrence reuse `PlayingBarsView`, whose four response envelopes follow measured output levels. A reference change resets the previous envelopes, paused/connecting output is flat and inactive occurrences have no indicator. Queue activity is informational: clicking it cannot invoke transport or mute. The Playback destination link breathes slowly between white and gray only during active catalogue/CD playback while another view is displayed. On the Playback view it keeps the steady selected accent; pause, stop and source retirement remove the off-view animation. Reduced-motion preferences disable it. This is a CSS-only cue and introduces no audio command, JavaScript animation timer or settings mutation.

## Waveform anticipation

The footer no longer draws a spinner while an envelope is being acquired. It retains correct-reference presentation and never paints the previous track's envelope as the next one. One exact-login/catalogue cache holds at most 24 validated envelopes of at most 2,048 peaks each, not audio buffers; failures stay retryable. After the current envelope is ready and playback has remained active for one second, the next queue occurrence is prepared. Actual reordered/shuffled occurrences and repeat-all wrap are honored; repeat-one and optical tracks do not trigger speculative reads. Clock polling does not postpone this timer. Pause, disposal and scope replacement retire scheduling/results. Only one speculative decode runs per cache; an active playback read can proceed independently. Existing Aède source guards and its persisted waveform cache remain authoritative. An uncached arbitrary jump or a slow server can still need time; no all-queue decode storm or acoustic gaplessness claim follows from this change.
