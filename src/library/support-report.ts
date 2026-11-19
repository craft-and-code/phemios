import { receiverFailure } from "../network-audio/profiles";
import { parseDiagnosticTail } from "./diagnostic-stream";
import { readPlaybackConnection, type PlaybackConnection } from "./playback-diagnostic-connection";
import type { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { engineVersions } from "./product-versions";

const number = (n: unknown) =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function label<const T extends readonly string[]>(
  value: unknown,
  choices: T,
): T[number] | undefined {
  return choices.find((known) => known === value);
}
function numericVersion(value: unknown) {
  return typeof value === "string" && /^\d[\da-z.-]{0,95}$/i.test(value) ? value : undefined;
}

/** Project only the fixed, read-only library summary. */
export function supportCatalogue(value: unknown) {
  const row = record(value);
  return {
    files: number(row.files),
    tracks: number(row.tracks),
    releases: number(row.releases),
    artists: number(row.artists),
    recordings: number(row.recordings),
    scanEpoch: number(row.scanned_at),
  };
}

export type LibraryAnalysis = "idle" | "queued" | "scanning" | "analyzing";
export type DatabaseStatus = "responding" | "not_loaded" | "unavailable";

function analysisState(value: unknown): LibraryAnalysis | undefined {
  if (!Array.isArray(value) || value.length > 64) return undefined;
  let result: LibraryAnalysis = "idle";
  for (const item of value) {
    const row = record(item);
    if (
      typeof row.task_kind !== "string" ||
      !label(row.status, ["running", "queued", "completed", "failed", "cancelled"])
    )
      return undefined;
    if (
      ![
        "scan",
        "analysis",
        "spectrum",
        "fingerprint",
        "mood_features",
        "library_generation",
        "library_generation_analyze",
        "library_generation_spectrum",
      ].includes(row.task_kind)
    )
      continue;
    if (row.status === "running" && row.task_kind === "scan") result = "scanning";
    else if (row.status === "running" && result !== "scanning") result = "analyzing";
    else if (row.status === "queued" && result === "idle") result = "queued";
  }
  return result;
}

export interface SupportLibraryHealth {
  status: PlaybackConnection;
  summary: ReturnType<typeof supportCatalogue> | undefined;
  database: DatabaseStatus;
  analysis: LibraryAnalysis | undefined;
}

/** Confirm the actual catalogue read and only summarize tasks this account may inspect. */
export async function readSupportLibrary(
  owner: AccountSession,
  source: SourceId,
  current: () => boolean,
  request: typeof requestAede,
): Promise<SupportLibraryHealth | undefined> {
  const status = await readPlaybackConnection(owner, source, current, request);
  if (!status || !current()) return;
  const [summary, analysis] = await Promise.all([
    status.catalogLoaded
      ? request("/api/v1/library", {}, "GET", null, source, owner).then(
          (response) => {
            const summary = supportCatalogue(response);
            return summary.tracks !== undefined &&
              summary.releases !== undefined &&
              summary.artists !== undefined
              ? summary
              : undefined;
          },
          () => undefined,
        )
      : undefined,
    owner.account.role === "admin" && status.capabilities?.includes("administrative_tasks_list")
      ? request("/api/admin/v1/tasks", {}, "GET", null, source, owner).then(
          analysisState,
          () => undefined,
        )
      : undefined,
  ]);
  if (!current()) return;
  return {
    status,
    summary,
    database: summary ? "responding" : status.catalogLoaded ? "unavailable" : "not_loaded",
    analysis,
  };
}

/** Diagnostic data is kept separate from the account, device names and media identities. */
export function supportHostFacts(value: unknown) {
  const row = record(value),
    storage = record(row.appStorage),
    catalogue = record(row.localCatalogue);
  return {
    os: label(row.os, ["macos", "windows", "linux"]),
    osVersion: numericVersion(row.osVersion),
    architecture: label(row.architecture, ["aarch64", "arm", "x86", "x86_64", "riscv64"]),
    cpuModel:
      typeof row.cpuModel === "string" && /^[\w .()+@/-]{1,100}$/.test(row.cpuModel)
        ? row.cpuModel
        : undefined,
    logicalCpus: number(row.logicalCpus),
    memoryBytes: number(row.memoryBytes),
    thermalState: label(row.thermalState, ["nominal", "fair", "serious", "critical"]),
    freeBytes: number(storage.freeBytes),
    capacityBytes: number(storage.capacityBytes),
    diskUsage: supportDiskUsage(
      number(storage.capacityBytes),
      number(storage.freeBytes),
      number(storage.libraryBytes),
    ),
    localCatalogue: {
      backend: label(catalogue.backend, ["sqlite", "json", "unknown"]),
      sizeBytes: number(catalogue.sizeBytes),
      state: label(catalogue.state, ["unavailable"]),
    },
  };
}

/** Divide one volume's capacity into free space and the remaining reported usage. */
export function supportDiskUsage(
  capacity: number | undefined,
  free: number | undefined,
  library: number | undefined,
) {
  if (capacity === undefined || capacity <= 0 || free === undefined || free > capacity)
    return undefined;
  const used = capacity - free;
  const libraryBytes = library !== undefined && library <= used ? library : undefined;
  return {
    capacityBytes: capacity,
    freeBytes: free,
    usedBytes: used,
    libraryBytes,
    systemAndOtherBytes: libraryBytes === undefined ? undefined : used - libraryBytes,
  };
}

export function supportVersions(value: {
  version: string;
  bridgeVersion: number;
  embedded?: unknown;
}) {
  return {
    app: numericVersion(value.version),
    bridge: number(value.bridgeVersion),
    embedded: engineVersions(value.embedded),
  };
}

export function supportPlayback(value: unknown, selectedPolicy: string) {
  const row = record(value),
    feedback = record(row.dsp_feedback),
    evidence = record(row.playback_evidence),
    output = record(evidence.output);
  return {
    selectedPolicy: label(selectedPolicy, [
      "dsp",
      "without-effects",
      "bit-perfect",
      "dop",
      "hqplayer",
    ]),
    status: label(row.status, ["idle", "connecting", "playing", "paused", "ended", "error"]),
    actualPolicy: label(row.policy, ["dsp", "without-effects", "bit-perfect", "dop", "hqplayer"]),
    producedPcm:
      feedback.stage === "produced_pcm"
        ? {
            guardedSamples: number(feedback.guarded_samples),
            transitionFrames: number(feedback.filter_transition_frames),
            limiterLatencyFrames: number(feedback.limiter_latency_frames),
            measuredPeak:
              typeof feedback.measured_peak === "boolean" ? feedback.measured_peak : undefined,
            preventiveHeadroomDb:
              typeof feedback.preventive_headroom_db === "number" &&
              Number.isFinite(feedback.preventive_headroom_db)
                ? feedback.preventive_headroom_db
                : undefined,
          }
        : undefined,
    sampleRate: number(row.sample_rate),
    sourceRate: number(row.source_rate),
    channels: number(output.channels),
    underrunFrames: number(row.underrun_frames),
    transport: label(row.transport, ["pcm", "dop", "integer"]),
    processingActive:
      typeof row.dsp_processing_active === "boolean" ? row.dsp_processing_active : undefined,
  };
}

/** A current system default can differ from the device opened at the start of the track. */
export function supportOutputRoute(
  state: { status: string; device: string },
  outputs: readonly { id: string; default: boolean; airplay?: true }[],
) {
  if (!["playing", "paused"].includes(state.status)) return undefined;
  if (state.device === "@hqplayer") return { kind: "hqplayer", evidence: "player" };
  const output = outputs.find((row) => (state.device ? row.id === state.device : row.default));
  if (output?.airplay)
    return {
      kind: "airplay",
      evidence: state.device ? "selected_device" : "current_system_default",
    };
  return undefined;
}

export function supportReceiver(status: unknown, protocol: unknown, failure?: unknown) {
  const kind = label(protocol, ["googlecast", "upnp", "openhome", "slimproto"]);
  const state = label(status, [
    "running",
    "stopping",
    "stopped",
    "completed",
    "stop_unconfirmed",
    "failed",
  ]);
  return kind && state
    ? { protocol: kind, status: state, failure: receiverFailure(failure) }
    : undefined;
}

export function supportActivePlayback(
  music: ReturnType<typeof supportPlayback>["status"],
  radio: string,
  podcast: string,
  receiver?: { status: string; protocol?: string },
) {
  const statuses = ["idle", "connecting", "playing", "paused", "ended", "error"] as const;
  const players = [
    { kind: "radio", status: label(radio, statuses) },
    { kind: "podcast", status: label(podcast, statuses) },
    { kind: "music", status: music ?? "idle" },
  ] as const;
  const remote = supportReceiver(receiver?.status, receiver?.protocol);
  return (
    players.find(({ status }) => status === "playing" || status === "connecting") ??
    (remote?.status === "running"
      ? { kind: remote.protocol, status: "playing" as const }
      : undefined) ??
    players.find(({ status }) => status === "paused") ??
    players[2]
  );
}

/** Reuse the ordered, sanitized native tail. Keep the newest entries within the mail budget. */
export function supportJournal(value: unknown) {
  const tail = parseDiagnosticTail(value);
  const entries: (typeof tail.entries)[number][] = [];
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const entry of [...tail.entries].reverse()) {
    bytes += encoder.encode(JSON.stringify(entry)).length + 1;
    if (bytes > 64 * 1024) break;
    entries.push(entry);
  }
  return {
    state: "available" as const,
    incomplete: tail.incomplete,
    droppedEvents: tail.dropped_events,
    skippedRecords: tail.skipped_records,
    omittedOlderEntries: tail.entries.length - entries.length,
    entries: entries.reverse(),
  };
}
