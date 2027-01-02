import { locale, t } from "../i18n";
/** The three disc views. DVD and Blu-ray share one video transport. */
export type OpticalMode = "cd" | "dvd" | "bluray";
export type VideoMode = Exclude<OpticalMode, "cd">;
export type DvdSourceKind = "disc" | "iso" | "folder" | "bluray";
export const videoMode = (kind: DvdSourceKind): VideoMode => (kind === "bluray" ? kind : "dvd");
/** Blu-ray discs state their stream's language and layout; DVD labels come from the decoder. */
export interface DvdChoice {
  id: number;
  label: string;
  language?: string;
  multichannel?: boolean | null;
}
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
  audios: DvdChoice[];
  subtitles: DvdChoice[];
  error: string;
  /** Lengths of a Blu-ray's programmes in milliseconds; empty or absent for a DVD. */
  programmes?: number[];
  /** Blu-ray programmes that could not be read. */
  unreadable?: number;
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
/** Input made in the video window. Phémios admits and performs it like its own controls. */
export type DvdRequest =
  | { kind: "play" | "pause" }
  | { kind: "seek"; position_ms: number }
  | { kind: "chapter"; index: number }
  | { kind: "navigate"; direction: number }
  | { kind: "volume"; value: number };
/** Malformed or unknown input is dropped: a key press must never raise an error on the picture. */
export function parseDvdInput(raw: unknown): { token: string; request: DvdRequest } | undefined {
  const { token, request } = (raw ?? {}) as { token?: unknown; request?: Record<string, unknown> };
  if (typeof token !== "string" || !/^[a-f0-9]{32}$/.test(token) || !request) return;
  const whole = (value: unknown, limit: number) =>
    Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= limit;
  const valid =
    request.kind === "play" ||
    request.kind === "pause" ||
    (request.kind === "seek" && whole(request.position_ms, Number.MAX_SAFE_INTEGER)) ||
    (request.kind === "chapter" && whole(request.index, 4096)) ||
    (request.kind === "navigate" && whole(request.direction, 5)) ||
    (request.kind === "volume" &&
      typeof request.value === "number" &&
      request.value >= 0 &&
      request.value <= 1);
  return valid ? { token, request: request as unknown as DvdRequest } : undefined;
}
/** Native-offered source choices; names contain no filesystem authority. */
export interface DvdSource {
  id: string;
  name: string;
  kind: DvdSourceKind;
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
        !["disc", "iso", "folder", "bluray"].includes(row.kind) ||
        typeof row.ready !== "boolean" ||
        (row.drive !== null &&
          (typeof row.drive !== "string" || !/^[a-f0-9]{16}$/.test(row.drive))),
    ) ||
    new Set(raw.map((row) => row.id)).size !== raw.length
  )
    throw Error(t("Sources DVD invalides."));
  return raw as DvdSource[];
}
export const isBluray = (media: DvdMedia | undefined): boolean => !!media?.programmes?.length;
/** Name a stream by what its disc states; identical descriptions stay distinguishable. */
export function choiceLabel(choice: DvdChoice, choices: readonly DvdChoice[]): string {
  if (!choice.language && choice.multichannel == null) return choice.label;
  const describe = (row: DvdChoice) => {
    const language = row.language
      ? new Intl.DisplayNames([locale()], { type: "language" }).of(row.language)
      : undefined;
    const layout =
      row.multichannel == null ? undefined : row.multichannel ? t("Multicanal") : t("Stéréo");
    // A subtitle format says nothing useful; its language does.
    const codec = row.multichannel == null && language ? undefined : row.label;
    return [language, codec, layout].filter(Boolean).join(" · ");
  };
  const label = describe(choice);
  const same = choices.filter((row) => describe(row) === label);
  return same.length > 1 ? `${label} (${same.indexOf(choice) + 1})` : label;
}
export type DvdAction =
  | { kind: "sources" }
  | { kind: "activate"; id: string }
  | { kind: "select"; source_kind: DvdSourceKind }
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
          (c) =>
            Number.isSafeInteger(c.id) &&
            typeof c.label === "string" &&
            c.label.length <= 256 &&
            /^(?:[a-z]{3})?$/.test(c.language ?? "") &&
            typeof (c.multichannel ?? false) === "boolean",
        ),
    ) ||
    !Array.isArray(m.programmes ?? []) ||
    (m.programmes ?? []).some((length) => !Number.isSafeInteger(length) || length <= 0) ||
    ((m.programmes?.length ?? 0) > 0 && m.programmes!.length !== m.titles) ||
    !Number.isSafeInteger(m.unreadable ?? 0) ||
    (m.unreadable ?? 0) < 0
  )
    throw Error(t("État DVD invalide."));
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
    throw Error(t("Format audio DVD invalide."));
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
      throw Error(t("Sortie audio DVD invalide."));
  }
  return value;
}
