import { createEffect, createSignal, onCleanup, untrack, on } from "solid-js";
import {
  measurement,
  parseChainBenchmark,
  type AudioChain,
  type AudioObservation,
  type ChainMeasurement,
  type ChainBenchmark,
} from "./audio-chain";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { t } from "../i18n";
/** Account-scoped measurement state; requests never select a device or start playback. */
export function createDspDiagnostic(options: {
  observation: () => AudioObservation;
  session: () => AccountSession | undefined;
  source: () => SourceId;
  capability: () => Promise<boolean>;
  request: (
    source: SourceId,
    owner: AccountSession,
    id: string,
    request: string,
    cancel?: boolean,
  ) => Promise<unknown>;
}) {
  const [duration, setDuration] = createSignal("30"),
    [running, setRunning] = createSignal(false),
    [measured, setMeasured] = createSignal<ChainMeasurement | null>(null),
    [benchmark, setBenchmark] = createSignal<ChainBenchmark | null>(null),
    [busy, setBusy] = createSignal(false),
    [feedback, setFeedback] = createSignal(""),
    [supported, setSupported] = createSignal(false);
  let first: AudioChain | undefined,
    started = 0,
    limit = 0,
    retired = false;
  let job:
    | {
        cancelled: boolean;
        request: string;
        id: string;
        owner: NonNullable<ReturnType<typeof options.session>>;
        source: ReturnType<typeof options.source>;
      }
    | undefined;
  void options
    .capability()
    .then((value) => {
      if (!retired) setSupported(value);
    })
    .catch(() => {});
  const cancelJob = () => {
    const held = job;
    if (held && !held.cancelled) {
      held.cancelled = true;
      if (!retired) setFeedback(t("Mesure DSP annulée."));
      void options.request(held.source, held.owner, held.id, held.request, true).catch(() => {});
    }
  };
  createEffect(() => {
    const observation = options.observation(),
      owner = options.session(),
      source = options.source(),
      active = running();
    untrack(() => {
      const c = observation.chain;
      if (active) {
        if (!c || !first || options.observation().state !== "playing") {
          setRunning(false);
          setFeedback(t("Flux interrompu ou en pause : observation arrêtée."));
        } else
          try {
            if (performance.now() - started >= limit) {
              setRunning(false);
              setFeedback(t("Observation terminée."));
              return;
            }
            const next = measurement(measured(), first, c, performance.now() - started);
            setMeasured(next);
            if (next.elapsedMs >= limit) {
              setRunning(false);
              setFeedback(t("Observation terminée."));
            }
          } catch (e) {
            setRunning(false);
            setFeedback(t(String(e instanceof Error ? e.message : e)));
          }
      }
      if (job && (!c || c.id !== job.id || owner !== job.owner || source !== job.source))
        cancelJob();
      if (benchmark() && c?.id !== benchmark()!.chainId) setBenchmark(null);
    });
  });
  createEffect(() => {
    if (!running()) return;
    const timer = setTimeout(() => {
      setRunning(false);
      setFeedback(t("Observation terminée."));
    }, limit);
    onCleanup(() => clearTimeout(timer));
  });
  createEffect(
    on(
      () => [options.session(), options.source()] as const,
      () => {
        cancelJob();
        setRunning(false);
        setMeasured(null);
        setBenchmark(null);
        setFeedback("");
      },
    ),
  );
  // Do not subscribe this effect to its own aggregate updates.
  function start() {
    const o = options.observation();
    if (
      !o.chain?.live ||
      o.chain.route === "network" ||
      o.chain.state !== "playing" ||
      o.state !== "playing"
    )
      return;
    first = o.chain;
    started = performance.now();
    limit = Number(duration()) * 1000;
    setMeasured(null);
    setFeedback("");
    setRunning(true);
  }
  async function profile() {
    const o = options.observation(),
      owner = options.session();
    if (
      !owner ||
      !o.chain ||
      busy() ||
      !supported() ||
      o.state !== "paused" ||
      !["catalogue", "cd"].includes(o.chain.route)
    )
      return;
    const held = {
      cancelled: false,
      owner,
      source: options.source(),
      id: o.chain.id,
      request: crypto.randomUUID().replaceAll("-", ""),
    };
    job = held;
    setBusy(true);
    setFeedback("");
    setBenchmark(null);
    try {
      const b = parseChainBenchmark(
        await options.request(held.source, owner, held.id, held.request),
        held.id,
      );
      if (
        !retired &&
        job === held &&
        !held.cancelled &&
        options.source() === held.source &&
        options.session() === owner &&
        options.observation().chain?.id === held.id
      )
        setBenchmark(b);
    } catch (e) {
      if (
        !retired &&
        job === held &&
        !held.cancelled &&
        options.source() === held.source &&
        options.session() === owner
      )
        setFeedback(t(e instanceof Error ? e.message : String(e)));
    } finally {
      if (job === held) {
        job = undefined;
        if (!retired) setBusy(false);
      }
    }
  }
  onCleanup(() => {
    retired = true;
    cancelJob();
  });
  const stop = () => {
    setRunning(false);
    setFeedback(t("Observation arrêtée."));
  };
  return {
    duration,
    setDuration,
    running,
    measured,
    benchmark,
    busy,
    feedback,
    setFeedback,
    supported,
    start,
    stop,
    profile,
    cancelJob,
  };
}
