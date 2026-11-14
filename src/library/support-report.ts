import { parseDiagnosticTail } from "./diagnostic-stream";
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

/** Diagnostic data is kept separate from the account, device names and media identities. */
export function supportHostFacts(value: unknown) {
  const row = record(value),
    storage = record(row.appStorage),
    catalogue = record(row.localCatalogue);
  return {
    os: label(row.os, ["macos", "windows", "linux"]),
    osVersion: numericVersion(row.osVersion),
    architecture: label(row.architecture, ["aarch64", "arm", "x86", "x86_64", "riscv64"]),
    logicalCpus: number(row.logicalCpus),
    memoryBytes: number(row.memoryBytes),
    freeBytes: number(storage.freeBytes),
    capacityBytes: number(storage.capacityBytes),
    localCatalogue: {
      backend: label(catalogue.backend, ["sqlite", "json", "unknown"]),
      sizeBytes: number(catalogue.sizeBytes),
      state: label(catalogue.state, ["unavailable"]),
    },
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
    sampleRate: number(row.sample_rate),
    sourceRate: number(row.source_rate),
    channels: number(output.channels),
    underrunFrames: number(row.underrun_frames),
    transport: label(row.transport, ["pcm", "dop", "integer"]),
    processingActive:
      typeof row.dsp_processing_active === "boolean" ? row.dsp_processing_active : undefined,
  };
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
