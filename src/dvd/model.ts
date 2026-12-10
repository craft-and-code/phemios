/** Read-only bounded DVD observation; local paths and VLC options remain native. */
export interface DvdMedia {
  name: string;
  status: "idle" | "connecting" | "playing" | "paused" | "ended" | "error";
  positionMs: number;
  durationMs: number;
  title: number;
  titles: number;
  chapter: number;
  chapters: number;
  audio: number;
  subtitle: number;
  audios: { id: number; label: string }[];
  subtitles: { id: number; label: string }[];
  error: string;
  audioOutput?: {
    sampleRate: number;
    channels: number;
    deviceChannels: number;
    bits: number;
    stereoDownmix: boolean;
    sourceEpoch: number;
  } | null;
  audioFormat?: {
    sampleRate: number;
    channelMask: number;
    decodedBits: number;
    epoch: number;
  } | null;
}
export type DvdCommand =
  | { kind: "pause" | "menu" }
  | { kind: "navigate"; direction: number }
  | { kind: "title" | "chapter"; index: number }
  | { kind: "audio" | "subtitle"; id: number }
  | { kind: "seek"; position_ms: number };
/** Native-offered source choices; names contain no filesystem authority. */
export interface DvdSource {
  id: string;
  name: string;
  kind: "disc" | "iso" | "folder";
  drive: string | null;
  ready: boolean;
}
export function dvdSources(raw: unknown): DvdSource[] {
  if (
    !Array.isArray(raw) ||
    raw.length > 33 ||
    raw.some(
      (row) =>
        !row ||
        !/^[a-f0-9]{32}$/.test(row.id) ||
        typeof row.name !== "string" ||
        row.name.length > 512 ||
        !["disc", "iso", "folder"].includes(row.kind) ||
        typeof row.ready !== "boolean" ||
        (row.drive !== null &&
          (typeof row.drive !== "string" || !/^[a-f0-9]{16}$/.test(row.drive))),
    ) ||
    new Set(raw.map((row) => row.id)).size !== raw.length
  )
    throw Error("Sources DVD invalides.");
  return raw as DvdSource[];
}
export type DvdAction =
  | { kind: "sources" }
  | { kind: "activate"; id: string }
  | { kind: "select"; source_kind: "disc" | "iso" | "folder" }
  | {
      kind: "start";
      token: string;
      device: string;
      policy: string;
      profile: string;
      volume: number;
    }
  | { kind: "configure"; token: string; policy: string; profile: string }
  | { kind: "volume"; token: string; value: number }
  | { kind: "control"; token: string; command: DvdCommand }
  | { kind: "status" | "stop" | "eject"; token: string }
  | { kind: "refresh"; token?: string };
export interface DvdSelection {
  token: string;
  media: DvdMedia;
}
export function dvdSelection(raw: unknown): DvdSelection | undefined {
  if (raw === null) return;
  const value = raw as DvdSelection;
  const m = value?.media;
  if (
    !value ||
    !/^[a-f0-9]{32}$/.test(value.token) ||
    !m ||
    typeof m.name !== "string" ||
    m.name.length > 256 ||
    !["idle", "connecting", "playing", "paused", "ended", "error"].includes(m.status) ||
    typeof m.error !== "string" ||
    m.error.length > 4096 ||
    [
      m.positionMs,
      m.durationMs,
      m.title,
      m.titles,
      m.chapter,
      m.chapters,
      m.audio,
      m.subtitle,
    ].some((n) => !Number.isSafeInteger(n) || n < -1) ||
    m.titles > 1024 ||
    m.chapters > 4096 ||
    ![m.audios, m.subtitles].every(
      (rows) =>
        Array.isArray(rows) &&
        rows.length <= 64 &&
        rows.every(
          (c) => Number.isSafeInteger(c.id) && typeof c.label === "string" && c.label.length <= 256,
        ),
    )
  )
    throw Error("État DVD invalide.");
  if (
    m.audioFormat != null &&
    (!Number.isInteger(m.audioFormat.sampleRate) ||
      m.audioFormat.sampleRate < 8000 ||
      m.audioFormat.sampleRate > 384000 ||
      !Number.isInteger(m.audioFormat.channelMask) ||
      m.audioFormat.channelMask <= 0 ||
      (m.audioFormat.channelMask & ~0x73f) !== 0 ||
      ![0, 8, 16, 20, 24, 32, 64].includes(m.audioFormat.decodedBits) ||
      m.audioFormat.channelMask.toString(2).replaceAll("0", "").length > 8 ||
      !Number.isSafeInteger(m.audioFormat.epoch) ||
      m.audioFormat.epoch <= 0)
  )
    throw Error("Format audio DVD invalide.");
  if (m.audioOutput != null) {
    const out = m.audioOutput,
      format = m.audioFormat;
    const sourceChannels = format?.channelMask.toString(2).replaceAll("0", "").length ?? 0;
    if (
      !format ||
      !Number.isSafeInteger(out.sourceEpoch) ||
      out.sourceEpoch !== format.epoch ||
      !Number.isInteger(out.sampleRate) ||
      out.sampleRate !== format.sampleRate ||
      !Number.isInteger(out.channels) ||
      out.channels < 1 ||
      out.channels > 8 ||
      !Number.isInteger(out.deviceChannels) ||
      out.deviceChannels < out.channels ||
      out.deviceChannels > 8 ||
      !Number.isInteger(out.bits) ||
      out.bits < (format.decodedBits === 16 ? 16 : 24) ||
      out.bits > 64 ||
      typeof out.stereoDownmix !== "boolean" ||
      (out.stereoDownmix
        ? sourceChannels <= 2 || out.channels !== 2
        : out.channels < sourceChannels)
    )
      throw Error("Sortie audio DVD invalide.");
  }
  return value;
}
