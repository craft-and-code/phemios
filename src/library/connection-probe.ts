import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
import { errorMessage } from "./aede-availability";
import type { ProbePlaybackLease } from "./connection-probe-playback";
import type { requestAede } from "../platform/desktop";
import { readPlaybackSession } from "./playback-diagnostic-connection";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";

export const CONNECTION_PROBE_SAMPLES = 8;
export interface ConnectionProbeResult {
  attempts: number;
  failures: number;
  elapsedMs: number;
  checkedAt: number;
  medianMs?: number;
  minimumMs?: number;
  maximumMs?: number;
  variationMs?: number;
}
/** Time complete authenticated application requests, including IPC, TLS, server work and native retries.
 * One request at a time; stop dispatch after 15 seconds. An in-flight request retains its transport deadline. */
export async function measureConnection(
  owner: AccountSession,
  source: SourceId,
  current: () => boolean,
  progress: (completed: number) => void,
  request: typeof requestAede,
): Promise<ConnectionProbeResult | undefined> {
  const started = performance.now(),
    times: number[] = [],
    variations: number[] = [];
  let attempts = 0,
    failures = 0,
    previous: number | undefined;
  while (current() && attempts < CONNECTION_PROBE_SAMPLES && performance.now() - started < 15000) {
    const before = performance.now();
    try {
      await readPlaybackSession(owner, source, current, request);
      if (!current()) return;
      const duration = performance.now() - before;
      times.push(duration);
      if (previous !== undefined) variations.push(Math.abs(duration - previous));
      previous = duration;
    } catch {
      if (!current()) return;
      failures++;
      previous = undefined;
    }
    progress(++attempts);
    if (attempts < CONNECTION_PROBE_SAMPLES && current() && performance.now() - started < 15000)
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
  }
  if (!current()) return;
  const sorted = [...times].sort((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  return {
    attempts,
    failures,
    elapsedMs: performance.now() - started,
    checkedAt: Date.now(),
    ...(sorted.length
      ? {
          minimumMs: sorted[0]!,
          maximumMs: sorted.at(-1)!,
          medianMs:
            sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2,
        }
      : {}),
    ...(variations.length
      ? { variationMs: variations.reduce((sum, n) => sum + n, 0) / variations.length }
      : {}),
  };
}

/** Explicit, owner-scoped test: never run on mount/recovery, overlap a pending request or retain another login's result. */
export function createConnectionProbe(
  scope: () => { owner: AccountSession; source: SourceId } | false,
  request: typeof requestAede,
  pause: () => Promise<ProbePlaybackLease | undefined> = async () => undefined,
) {
  const held = createMemo(scope),
    [result, setResult] = createSignal<ConnectionProbeResult>(),
    [progress, setProgress] = createSignal(0),
    [running, setRunning] = createSignal(false),
    [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  let sequence = 0,
    disposed = false;
  const cancel = () => {
    sequence++;
    setRunning(false);
  };
  createEffect(
    on(held, () => {
      cancel();
      setResult(undefined);
      setError("");
      setProgress(0);
    }),
  );
  onCleanup(() => {
    disposed = true;
    sequence++;
  });
  return {
    result,
    error,
    progress,
    running,
    pending,
    cancel,
    async run() {
      const captured = held();
      if (disposed || !captured || pending()) return;
      const ticket = ++sequence;
      const current = () => !disposed && ticket === sequence && held() === captured;
      setResult(undefined);
      setError("");
      setProgress(0);
      setRunning(true);
      setPending(true);
      let lease: ProbePlaybackLease | undefined;
      const ownerCurrent = () => {
        const live = scope();
        return !!live && live.owner === captured.owner && live.source === captured.source;
      };
      try {
        lease = await pause();
        const answer = await measureConnection(
          captured.owner,
          captured.source,
          () => current() && (!lease || lease.current()),
          (completed) => {
            if (current()) setProgress(completed);
          },
          request,
        );
        if (current()) {
          setResult(answer);
          if (!answer) setError(t("Test interrompu car la lecture a changé."));
        }
      } catch (failure) {
        if (current()) setError(errorMessage(failure));
      } finally {
        try {
          if (ownerCurrent() && lease?.current()) await lease.resume();
        } catch (failure) {
          if (!disposed && ownerCurrent()) setError(errorMessage(failure));
        }

        if (!disposed) {
          setPending(false);
          if (current()) setRunning(false);
        }
      }
    },
  };
}
