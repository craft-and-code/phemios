import { parsePlaybackEvidence, type PlaybackEvidence } from "../../packages/ui/playback-evidence";
import { parseDspFeedback, type DspFeedback } from "../../packages/ui/dsp-feedback";
import { t } from "../i18n";
import { parseCdWaveform } from "../cd/waveform";
import type { Waveform } from "./waveform";
/** Public native playback state. Its clock counts source frames consumed by the callback. */
export interface PlaybackState {
  preparation?: "album_normalization" | null;
  policy?: "without-effects" | "dsp" | "dop" | "bit-perfect" | "hqplayer";
  underrun_frames?: number;
  sleep_token?: number;
  sleep_fading?: boolean;
  playback_evidence?: PlaybackEvidence | null;
  dsp_feedback?: DspFeedback | null;
  ramp_ms?: number;
  dsd_pcm_rate?: number;
  assume_alac_layout?: boolean;
  transport?: "pcm" | "dop" | "integer";
  source_rate?: number | null;
  dop_muted?: boolean;
  /** Physical CD playback never inherits a remote account/reference namespace. */
  source?: "aede" | "cd";
  cd_waveform?: Waveform | null;
  spectrum?: readonly number[];
  spectrum_hz?: readonly number[];
  shuffled: boolean;
  repeat: "off" | "one" | "all";
  queue: readonly number[];
  protection?: {
    reduction_db: number;
    maximum_reduction_db: number;
    input_peak_dbtp: number | null;
    output_peak_dbtp: number | null;
    headroom_db: number | null;
    measured: boolean;
    reserve_db: number;
  } | null;
  convolution?: {
    sample_rate: number;
    channels: number;
    frames: number;
    name?: string | null;
  } | null;
  dsp_processing_active?: boolean;
  dsp_guarded_samples?: number;
  preventive_headroom?: { gain_db: number; measured: boolean } | null;
  protected_occurrences?: readonly number[];
  status: "idle" | "connecting" | "playing" | "paused" | "ended" | "error";
  reference: string;
  index: number;
  /** Slot bound for stable occurrence ids; visible queue size is queue.length. */
  total: number;
  position_ms: number;
  duration_ms: number | null;
  sample_rate: number;
  volume: number;
  history_confirmed: boolean;
  /** Durable PCM listening updates within the native queue, including retired tracks. */
  history_revision?: number;
  device: string;
  error: string;
  seek_id: number;
  queue_id: number;
  level: number;
  levels: readonly number[];
  /** Linear quasi-peak amplitudes of the first native PCM channel pair. */
  ppm_levels?: readonly number[];
}
export interface AudioOutput {
  airplay?: true;
  dop?: boolean;
  integer?: boolean;
  id: string;
  name: string;
  default: boolean;
}
export const idlePlayback: PlaybackState = {
  shuffled: false,
  repeat: "off",
  queue: [],
  status: "idle",
  reference: "",
  index: 0,
  total: 0,
  position_ms: 0,
  duration_ms: null,
  sample_rate: 0,
  volume: 0.5,
  history_confirmed: false,
  device: "",
  error: "",
  seek_id: 0,
  queue_id: 0,
  level: 0,
  levels: [0, 0, 0, 0],
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("État audio invalide."));
  return value as Record<string, unknown>;
}
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
/** Reject malformed native responses rather than inventing a playback clock or output. */
export function parsePlayback(value: unknown): PlaybackState {
  const v = object(value);
  if (
    v.preparation !== undefined &&
    v.preparation !== null &&
    v.preparation !== "album_normalization"
  )
    throw new Error(t("État audio invalide."));
  if (
    (v.policy !== undefined &&
      (typeof v.policy !== "string" ||
        !["without-effects", "dsp", "dop", "bit-perfect", "hqplayer"].includes(v.policy))) ||
    (v.underrun_frames !== undefined && !count(v.underrun_frames)) ||
    (v.sleep_token !== undefined && !count(v.sleep_token)) ||
    (v.sleep_fading !== undefined && typeof v.sleep_fading !== "boolean") ||
    (v.ramp_ms !== undefined && (!count(v.ramp_ms) || Number(v.ramp_ms) > 100)) ||
    (v.dsd_pcm_rate !== undefined && ![88200, 176400, 352800].includes(Number(v.dsd_pcm_rate))) ||
    (v.dsd_pcm_rate !== undefined && typeof v.dsd_pcm_rate !== "number") ||
    (v.assume_alac_layout !== undefined && typeof v.assume_alac_layout !== "boolean") ||
    (v.transport !== undefined &&
      v.transport !== "pcm" &&
      v.transport !== "dop" &&
      v.transport !== "integer") ||
    (v.dop_muted !== undefined && typeof v.dop_muted !== "boolean") ||
    (v.source_rate !== undefined &&
      v.source_rate !== null &&
      v.source_rate !== 2822400 &&
      v.source_rate !== 5644800 &&
      v.source_rate !== 11289600 &&
      v.source_rate !== 22579200) ||
    (v.source !== undefined && v.source !== "aede" && v.source !== "cd") ||
    !(["idle", "connecting", "playing", "paused", "ended", "error"] as unknown[]).includes(
      v.status,
    ) ||
    ![v.reference, v.device, v.error].every((s) => typeof s === "string") ||
    ![v.index, v.total, v.position_ms, v.sample_rate].every(count) ||
    Number(v.total) > 4096 ||
    (Number(v.total) > 0 && Number(v.index) >= Number(v.total)) ||
    (v.duration_ms !== null && !count(v.duration_ms)) ||
    typeof v.volume !== "number" ||
    !Number.isFinite(v.volume) ||
    v.volume < 0 ||
    v.volume > 1 ||
    typeof v.history_confirmed !== "boolean" ||
    (v.history_revision !== undefined && !count(v.history_revision))
  )
    throw new Error(t("État audio invalide."));
  if (
    v.levels !== undefined &&
    (!Array.isArray(v.levels) ||
      v.levels.length !== 4 ||
      !v.levels.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1))
  )
    throw new Error(t("Niveaux audio invalides."));
  if (
    v.ppm_levels !== undefined &&
    (!Array.isArray(v.ppm_levels) ||
      v.ppm_levels.length !== 2 ||
      !v.ppm_levels.every(
        (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1.025,
      ))
  )
    throw new Error(t("Niveaux audio invalides."));
  if (
    (v.spectrum !== undefined || v.spectrum_hz !== undefined) &&
    (!Array.isArray(v.spectrum) ||
      v.spectrum.length !== 24 ||
      !v.spectrum.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1) ||
      !Array.isArray(v.spectrum_hz) ||
      v.spectrum_hz.length !== 24 ||
      !v.spectrum_hz.every(
        (n) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 20000,
      ))
  )
    throw new Error(t("Niveaux audio invalides."));
  if (v.queue_id !== undefined && !count(v.queue_id))
    throw new Error(t("File de lecture invalide."));
  if (v.seek_id !== undefined && !count(v.seek_id))
    throw new Error(t("Confirmation de position invalide."));
  if (
    v.level !== undefined &&
    (typeof v.level !== "number" || !Number.isFinite(v.level) || v.level < 0 || v.level > 1)
  )
    throw new Error(t("Niveau audio invalide."));
  if (v.repeat !== undefined && !["off", "one", "all"].includes(String(v.repeat)))
    throw new Error(t("Répétition invalide."));
  if (v.shuffled !== undefined && typeof v.shuffled !== "boolean")
    throw new Error(t("File de lecture invalide."));
  if (
    v.queue !== undefined &&
    (!Array.isArray(v.queue) ||
      v.queue.length > 4096 ||
      v.queue.length > Number(v.total) ||
      new Set(v.queue).size !== v.queue.length ||
      !v.queue.every((index) => count(index) && index < Number(v.total)))
  )
    throw new Error(t("File de lecture invalide."));
  if (
    v.protected_occurrences !== undefined &&
    (!Array.isArray(v.protected_occurrences) ||
      v.protected_occurrences.length > 3 ||
      v.protected_occurrences.some((index) => !count(index) || index >= Number(v.total)))
  )
    throw new Error(t("File de lecture invalide."));
  if (v.cd_waveform !== undefined && v.cd_waveform !== null) {
    if (v.source !== "cd") throw new Error(t("Forme d’onde invalide."));
    parseCdWaveform(v.cd_waveform, String(v.reference), v.duration_ms as number | null);
  }
  if (v.protection !== undefined && v.protection !== null) {
    const protection = object(v.protection);
    if (
      typeof protection.measured !== "boolean" ||
      ["reduction_db", "maximum_reduction_db", "reserve_db"].some(
        (key) =>
          typeof protection[key] !== "number" ||
          !Number.isFinite(protection[key]) ||
          Number(protection[key]) < 0,
      ) ||
      ["input_peak_dbtp", "output_peak_dbtp", "headroom_db"].some(
        (key) =>
          protection[key] !== null &&
          (typeof protection[key] !== "number" || !Number.isFinite(protection[key])),
      )
    )
      throw new Error(t("État de lecture invalide."));
  }
  if (v.dsp_guarded_samples !== undefined && !count(v.dsp_guarded_samples))
    throw new Error(t("État de lecture invalide."));
  if (v.preventive_headroom !== undefined && v.preventive_headroom !== null) {
    const h = object(v.preventive_headroom);
    if (
      typeof h.measured !== "boolean" ||
      typeof h.gain_db !== "number" ||
      !Number.isFinite(h.gain_db) ||
      h.gain_db > 0
    )
      throw new Error(t("État de lecture invalide."));
  }
  if (v.dsp_processing_active !== undefined && typeof v.dsp_processing_active !== "boolean")
    throw new Error(t("État de lecture invalide."));
  if (v.convolution !== undefined && v.convolution !== null) {
    const ir = object(v.convolution);
    if (
      !Number.isInteger(ir.sample_rate) ||
      Number(ir.sample_rate) < 8000 ||
      Number(ir.sample_rate) > 384000 ||
      (ir.channels !== 1 && ir.channels !== 2) ||
      !Number.isInteger(ir.frames) ||
      Number(ir.frames) < 1 ||
      Number(ir.frames) > 65536 ||
      (ir.name != null &&
        (typeof ir.name !== "string" || ir.name.length > 255 || /\p{Cc}/u.test(ir.name)))
    )
      throw new Error(t("État de lecture invalide."));
  }
  if (v.playback_evidence !== undefined) parsePlaybackEvidence(v.playback_evidence);
  if (v.dsp_feedback !== undefined) parseDspFeedback(v.dsp_feedback);
  return {
    ...(v.spectrum === undefined
      ? {}
      : { spectrum: v.spectrum as number[], spectrum_hz: v.spectrum_hz as number[] }),
    ...v,
    shuffled: v.shuffled ?? false,
    repeat: v.repeat ?? "off",
    queue: v.queue ?? [],
    seek_id: v.seek_id ?? 0,
    queue_id: v.queue_id ?? 0,
    level: v.level ?? 0,
    levels: v.levels ?? [0, 0, 0, 0],
  } as unknown as PlaybackState;
}
/** Outputs are explicitly discovered on the native host, never guessed from the catalog. */
export function parseOutputs(value: unknown): AudioOutput[] {
  if (!Array.isArray(value) || value.length > 65) throw new Error(t("Sorties audio invalides."));
  const seen = new Set<string>();
  const outputs = value.map((item) => {
    const v = object(item);
    const original = v.dop === true || v.integer === true;
    if (
      typeof v.id !== "string" ||
      !v.id ||
      (original
        ? new TextEncoder().encode(v.id).length > (v.integer === true ? 4105 : 4111)
        : v.id.length > 2048) ||
      (v.dop !== undefined && typeof v.dop !== "boolean") ||
      (v.integer !== undefined && typeof v.integer !== "boolean") ||
      (v.integer === true && v.dop === true) ||
      (v.integer === true && !v.id.startsWith("@integer/")) ||
      (v.integer !== true && v.id.startsWith("@integer/")) ||
      (v.dop === true && !v.id.startsWith("@dop/")) ||
      (v.dop !== true && v.id.startsWith("@dop/")) ||
      (v.airplay !== undefined &&
        (v.airplay !== true || original || !v.id.startsWith("coreaudio:"))) ||
      seen.has(v.id) ||
      typeof v.name !== "string" ||
      typeof v.default !== "boolean"
    )
      throw new Error(t("Sorties audio invalides."));
    seen.add(v.id);
    return {
      id: v.id,
      name: v.name,
      default: v.default,
      ...(v.airplay === true ? { airplay: true as const } : {}),
      ...(v.dop === undefined ? {} : { dop: v.dop as boolean }),
      ...(v.integer === undefined ? {} : { integer: v.integer as boolean }),
    };
  });
  if (outputs.length > 64 && !seen.has("@hqplayer")) throw new Error(t("Sorties audio invalides."));
  return outputs;
}
