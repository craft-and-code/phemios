import { parseDspFeedback, type DspFeedback } from "../../packages/ui/dsp-feedback";
import { parsePlaybackEvidence, type PlaybackEvidence } from "../../packages/ui/playback-evidence";

export type ChainFormat = { rate: number; channels: number | null; bits: number | null };
export interface AudioChain {
  version: 1;
  live: boolean;
  state: "playing" | "paused";
  id: string;
  route: "catalogue" | "cd" | "media" | "integer" | "dop" | "network";
  destination: "device" | "tv" | "network";
  policy: "dsp" | "without-effects" | "bit-perfect" | "dop" | "original";
  scope?: "prepared_pcm" | "original_file";
  occurrence?: number;
  bytesSent?: number;
  renderedFrames?: number;
  precision: 64 | null;
  effects: string[];
  input: ChainFormat | null;
  output: ChainFormat;
  health: PlaybackEvidence["output"];
  diagnostics: DspFeedback | null;
  consumedFrames: number | null;
}
export const effectNames: Record<string, string> = {
  filter_transition: "Transition des filtres",
  album_correction: "Correction propre à l’album",
  crossfade: "Fondu entre pistes",
  channel_mapping: "Adaptation des canaux",
  tone: "Graves / aigus",
  gain: "Gain source",
  equalizer: "Égaliseur",
  convolution: "Convolution",
  crossfeed: "Crossfeed",
  limiter: "Limiteur",
  source_channels: "Traitement des canaux",
  resampling: "Rééchantillonnage",
  volume: "Volume",
};
const count = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
function format(value: unknown, source = false): ChainFormat | null {
  if (source && value === null) return null;
  const f = value as ChainFormat;
  if (
    !f ||
    !count(f.rate) ||
    f.rate < 8000 ||
    f.rate > 1536000 ||
    !(f.channels === null || (count(f.channels) && f.channels >= 1 && f.channels <= 8)) ||
    !(f.bits === null || [8, 16, 20, 24, 32, 53, 64].includes(f.bits))
  )
    throw Error("Format audio observé invalide.");
  return f;
}
/** Unknown/old native contracts stay unknown; saved preferences never complete these facts. */
export function parseAudioChain(value: unknown): AudioChain | null {
  if (value == null) return null;
  const c = value as AudioChain;
  if (
    c.version !== 1 ||
    typeof c.live !== "boolean" ||
    !["playing", "paused"].includes(c.state) ||
    (!c.live && c.state !== "paused") ||
    typeof c.id !== "string" ||
    c.id.length > 160 ||
    !c.id ||
    !["catalogue", "cd", "media", "integer", "dop", "network"].includes(c.route) ||
    !["device", "tv", "network"].includes(c.destination) ||
    !["dsp", "without-effects", "bit-perfect", "dop", "original"].includes(c.policy) ||
    ![64, null].includes(c.precision) ||
    !Array.isArray(c.effects) ||
    c.effects.length > 16 ||
    c.effects.some((e) => !Object.hasOwn(effectNames, e)) ||
    !(c.consumedFrames === null || count(c.consumedFrames))
  )
    throw Error("Chaîne audio observée invalide.");
  const network = c.route === "network";
  if (
    network
      ? c.destination !== "network" ||
        !["prepared_pcm", "original_file"].includes(c.scope ?? "") ||
        !count(c.occurrence) ||
        c.occurrence >= 64 ||
        !count(c.bytesSent) ||
        c.bytesSent === 0 ||
        c.health !== null ||
        c.consumedFrames !== null ||
        (c.scope === "prepared_pcm"
          ? c.policy !== "dsp" || !count(c.renderedFrames)
          : c.policy !== "original")
      : c.destination === "network" || c.scope !== undefined
  )
    throw Error("Parcours réseau incohérent.");
  const pcm =
    ["catalogue", "cd", "media"].includes(c.route) || (network && c.scope === "prepared_pcm");
  if (
    pcm
      ? c.precision !== 64 || !["dsp", "without-effects"].includes(c.policy)
      : c.precision !== null ||
        c.effects.length !== 0 ||
        c.policy !== (network ? "original" : c.route === "dop" ? "dop" : "bit-perfect")
  )
    throw Error("Parcours audio incohérent.");
  const input = format(c.input, true),
    output = format(c.output)!,
    health = parsePlaybackEvidence({
      version: 1,
      source: null,
      transport: null,
      output: c.health,
    })!.output,
    diagnostics = parseDspFeedback(c.diagnostics);
  if (
    (!c.live && (health !== null || c.consumedFrames !== null)) ||
    (health && health.sample_rate !== output.rate) ||
    (diagnostics && diagnostics.sample_rate !== output.rate) ||
    (pcm && (!input || output.channels === null)) ||
    (!pcm && diagnostics !== null)
  )
    throw Error("Parcours audio incohérent.");
  return { ...c, input, output, health, diagnostics };
}
export type AudioObservation = {
  chain: AudioChain | null;
  state: "playing" | "paused" | "idle" | "unknown" | "external";
  reason: string;
};
/** The actual native media lease outranks a previously paused catalogue session. */
export function observeAudio(
  raw: unknown,
  expected: "media" | "network" | "local",
): AudioObservation {
  const r = raw as { audio_chain?: unknown; status?: string; device?: string };
  if (
    expected === "local" &&
    r?.device === "@hqplayer" &&
    ["playing", "paused"].includes(r.status ?? "")
  )
    return {
      chain: null,
      state: "external",
      reason: "Traitement confié à HQPlayer ; le DSP local n’est pas utilisé.",
    };
  const chain = parseAudioChain(r?.audio_chain);
  if (expected === "network" ? chain?.route !== "network" : chain?.route === "network")
    return {
      chain: null,
      state: "unknown",
      reason: "En attente du flux réseau confirmé par le récepteur.",
    };

  if (expected === "media" && chain?.route !== "media")
    return {
      chain: null,
      state: "unknown",
      reason: "En attente de l’observation du média intégré.",
    };
  if (chain)
    return {
      chain,
      state: chain.state,
      reason: "Flux ouvert observé par le moteur audio.",
    };
  return {
    chain: null,
    state: expected === "local" && ["idle", "ended"].includes(r?.status ?? "") ? "idle" : "unknown",
    reason: "Aucun flux ouvert observé. La qualité du récepteur n’est pas mesurée.",
  };
}
export function chainLabel(o: AudioObservation): string {
  if (!o.chain)
    return o.state === "idle"
      ? "Aucun flux audio"
      : o.state === "external"
        ? "HQPlayer · DSP externe"
        : "DSP · non observé";
  if (!o.chain.live) return "Dernier flux observé · sortie fermée";
  if (o.chain.policy === "original") return "Fichier d’origine · DSP contourné";
  if (o.chain.route === "dop") return "DoP · DSP contourné";
  if (o.chain.route === "integer") return "Bit-perfect · DSP contourné";
  return o.chain.effects.length ? "DSP 64 bits · actif" : "DSP 64 bits · neutre";
}
export type ChainMeasurement = {
  chainId: string;
  samples: number;
  elapsedMs: number;
  minBufferMs: number | null;
  maxBufferMs: number | null;
  missingFrames: number | null;
  xruns: number | null;
  peakDbfs: number | null;
  reductionDb: number | null;
};
export function measurement(
  previous: ChainMeasurement | null,
  first: AudioChain,
  current: AudioChain,
  elapsedMs: number,
): ChainMeasurement {
  if (first.id !== current.id) throw Error("Le flux audio a changé. La mesure a été arrêtée.");
  if (first.route === "network" || current.route === "network")
    throw Error("Mesures de préparation du flux transmis ; traitements du récepteur non mesurés.");
  const h = current.health,
    d = current.diagnostics;
  const queued = h ? (h.queued_frames * 1000) / h.sample_rate : null;
  const peaks = d?.output_peak_dbfs.filter((n): n is number => n !== null) ?? [];
  const peak = peaks.length ? Math.max(...peaks) : null;
  const reduction = d?.limiter?.reduction_db ?? null;
  const minimum = (a: number | null | undefined, b: number | null) =>
    a == null ? b : b == null ? a : Math.min(a, b);
  const maximum = (a: number | null | undefined, b: number | null) =>
    a == null ? b : b == null ? a : Math.max(a, b);
  if (
    h &&
    first.health &&
    (h.underrun_frames < first.health.underrun_frames || h.driver_xruns < first.health.driver_xruns)
  )
    throw Error("Les compteurs audio ont été réinitialisés. Relancez la mesure.");
  return {
    chainId: current.id,
    samples: (previous?.samples ?? 0) + 1,
    elapsedMs,
    minBufferMs: minimum(previous?.minBufferMs, queued),
    maxBufferMs: maximum(previous?.maxBufferMs, queued),
    missingFrames: h && first.health ? h.underrun_frames - first.health.underrun_frames : null,
    xruns: h && first.health ? h.driver_xruns - first.health.driver_xruns : null,
    peakDbfs: maximum(previous?.peakDbfs, peak),
    reductionDb: maximum(previous?.reductionDb, reduction),
  };
}
export interface SoftwareChainBenchmark {
  version: 1;
  scope: "decode_dsp_queue_conversion";
  fixture: "one_second_float64_wav";
  input: { rate: number; channels: number; mask: number };
  output: { rate: number; channels: number; mask: number; sampleFormat: string };
  inputFrames: number;
  outputFrames: number;
  complete: boolean;
  setupMs: number;
  decodeMs: number;
  dspMs: number;
  queueConversionMs: number;
  finishMs: number;
  wallMs: number;
  audioMs: number;
  blocks: number;
  medianBlockMs: number;
  p95BlockMs: number;
  p99BlockMs: number;
  maximumBlockMs: number;
  timingScope: "block_times_exclude_packet_decode";
  outputBufferBytes: number;
}
function validSoftwareChain(value: SoftwareChainBenchmark) {
  return (
    value?.version === 1 &&
    value.scope === "decode_dsp_queue_conversion" &&
    value.fixture === "one_second_float64_wav" &&
    value.audioMs > 0 &&
    value.inputFrames > 0 &&
    value.blocks > 0 &&
    value.timingScope === "block_times_exclude_packet_decode" &&
    typeof value.complete === "boolean" &&
    [value.input, value.output].every(
      (f) =>
        f &&
        count(f.rate) &&
        f.rate >= 8000 &&
        f.rate <= 384000 &&
        count(f.channels) &&
        f.channels >= 1 &&
        f.channels <= 8 &&
        count(f.mask) &&
        f.mask > 0,
    ) &&
    ["i8", "i16", "i24", "i32", "i64", "u8", "u16", "u24", "u32", "u64", "f32", "f64"].includes(
      value.output.sampleFormat,
    ) &&
    [value.inputFrames, value.outputFrames, value.blocks, value.outputBufferBytes].every(count) &&
    [
      value.setupMs,
      value.decodeMs,
      value.dspMs,
      value.queueConversionMs,
      value.finishMs,
      value.wallMs,
      value.audioMs,
      value.medianBlockMs,
      value.p95BlockMs,
      value.p99BlockMs,
      value.maximumBlockMs,
    ].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)
  );
}
export interface ChainBenchmark {
  version: 1;
  chainId: string;
  scope: "synthetic_observed_profile";
  signal: "997hz_0.01_peak";
  softwareChain?: SoftwareChainBenchmark | null;
  stages: {
    stage: string;
    setupMs: number;
    processingMs: number;
    maximumBlockMs: number;
    medianBlockMs: number;
    p95BlockMs: number;
    p99BlockMs: number;
    finishMs: number;
    blocks: number;
    inputFrames: number;
    outputFrames: number;
    audioMs: number;
    inputBufferBytes: number;
  }[];
}
export function parseChainBenchmark(raw: unknown, expected?: string): ChainBenchmark {
  const b = raw as ChainBenchmark;
  if (
    b?.version !== 1 ||
    typeof b.chainId !== "string" ||
    b.chainId.length > 160 ||
    (expected !== undefined && b.chainId !== expected) ||
    b.scope !== "synthetic_observed_profile" ||
    b.signal !== "997hz_0.01_peak" ||
    !Array.isArray(b.stages) ||
    !b.stages.length ||
    b.stages.length > 6 ||
    (b.softwareChain != null && !validSoftwareChain(b.softwareChain)) ||
    b.stages.some(
      (s) =>
        !["chain", "source", "equalizer", "convolution", "crossfeed", "limiter"].includes(
          s.stage,
        ) ||
        ![
          s.setupMs,
          s.processingMs,
          s.maximumBlockMs,
          s.medianBlockMs,
          s.p95BlockMs,
          s.p99BlockMs,
          s.finishMs,
          s.audioMs,
        ].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) ||
        ![s.blocks, s.inputFrames, s.outputFrames, s.inputBufferBytes].every(count),
    )
  )
    throw Error("Résultat du banc DSP invalide.");
  return b;
}
