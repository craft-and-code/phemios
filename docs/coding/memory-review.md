# Memory review — 2026-11-25

This review covers Aède and Phémios source lifetimes and isolated macOS regressions. It does not establish long-duration memory stability of the installed application, a real library, a television or a physical audio driver. Rust prevents many invalid accesses, but reference cycles and deliberately forgotten allocations can still leak; see the [Rust reference-cycle explanation](https://doc.rust-lang.org/book/ch15-06-reference-cycles.html).

## Confirmed retention and correction

Phémios `createQueueResume` retained one `Entry` per visited account/policy profile in its process-local `Map`. Each entry could retain its immutable login, serialized bookmark and complete queue metadata even after leaving that profile. The map had no eviction. These are ordinary reachable JavaScript objects, so a native unreachable-allocation detector would not diagnose them.

The correction removes entries whose account/login/profile is no longer active, flushing a pending save first. Disk remains the owner of inactive resume intent. Re-entering a profile reads its persisted bookmark again. Active local and remote entries remain independent; existing account-replacement guards still prevent attributing an old queue to a new owner.

The focused regression visits 100 distinct synthetic profiles and keeps only weak references to their queue arrays. With explicit garbage collection, all **100** arrays remained reachable before the correction; **0** remain afterward. The ordinary suite also checks re-reading an inactive profile's persisted intent, logout, policy changes, pagehide and mixed audio/video queues. This is queue-object lifetime evidence, not a measurement of whole-process RSS or a WebKit heap snapshot.

Run the collection regression explicitly (the normal runner skips it when `gc` is absent):

```sh
node node_modules/vitest/vitest.mjs run src/library/queue-resume.test.ts --pool=forks --maxWorkers=1 --execArgv=--expose-gc
```

## Native checks

macOS `leaks --noContent --atExit -- <test-binary> <filter> --test-threads=1` ran on freshly built isolated test processes, with fictional fixtures and no capture permission or installed-App changes:

| Target                                            | Exercised checks                                                                              | Result                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------- |
| Phémios `presentation_server::`                   | 7 HTTP capability, bounded-client and retirement tests                                        | 0 reported leaks / 0 leaked bytes |
| Aède `native_output::coreaudio::context::tests::` | 3 callback-token lifetime, reuse/race and capacity tests, including 1,000 replacement clients | 0 reported leaks / 0 leaked bytes |
| Aède server task registry                         | Bounded completed-task retention and preservation of running tasks                            | 0 reported leaks / 0 leaked bytes |
| Aède server `personal::album_selection::tests::`  | 7 authenticated selection, omission, timeout and cancellation cases                           | 0 reported leaks / 0 leaked bytes |
| Aède PCM selection cancellation                   | Cancellation releases a waiting blocking worker                                               | 0 reported leaks / 0 leaked bytes |

The review also followed bounded server session/job/lyrics/artwork caches, playback profile leases, radio metadata/logo caches, TV HLS resources, and frontend animation/listener/observer cleanup. No additional unbounded retention was confirmed in those paths. This is a scoped review, not proof that every allocation in both repositories is leak-free.

Aède deliberately retains a bounded CoreAudio callback allocation/lease until process exit if a driver callback remains stalled or retirement is unconfirmed. Its source documents this safety fallback; removing it blindly could introduce use-after-free or unsafe device reuse. Normal confirmed retirement releases the clients, as checked above. The tests do not simulate every third-party driver failure.

## Remaining acceptance

A real endurance session should sample the native host and its own WebKit processes separately while repeating the reported workload (idle, radio navigation, track changes, video playback and TV start/stop). Compare post-warm-up plateaus and released resources, rather than interpreting retained allocator capacity or one RSS sample as a leak. No such multi-hour installed-App measurement was performed in this review.
