import { getRuntimeInfo, requestAede } from "../platform/desktop";
import { referenceSource } from "./sources";
import type { AccountSession } from "./server";
import { t } from "../i18n";
export type EacStatus = "match" | "mismatch" | "unknown" | "unsupported" | "error";
export interface EacDigest {
  md5: string;
  crc32: string;
  sha256: string;
}
export interface EacTrack {
  number: number;
  filename: string | null;
  test_crc: string | null;
  copy_crc: string | null;
  test_copy: EacStatus;
  copy_ok: boolean;
  frames: number | null;
  problems: string[];
  accurate_rip: string[];
}
export interface EacSession {
  version: string;
  supported_language: boolean;
  complete: boolean;
  extraction: EacStatus;
  include_null_samples: boolean | null;
  range: boolean;
  settings: string[];
  tracks: EacTrack[];
  databases: string[];
  log_checksum: EacStatus;
  checksum_value: string | null;
  warnings: string[];
}
export interface EacCheck {
  session: number;
  track: number;
  id: string | null;
  audio_crc: EacStatus;
  actual_crc: string | null;
  file_digest: EacDigest | null;
  reference_digest: EacDigest | null;
  baseline: EacStatus;
  flac_md5: string | null;
  reason: string | null;
}
export interface EacCoverage {
  session: number;
  tracks: number;
  compared: number;
  status: "matched" | "different" | "partial" | "unsupported" | "unchecked";
  missing: number[];
}
export interface EacEntry {
  error?: string | null;
  id: string;
  name: string;
  log: { version: number; encoding: string; text: string; sessions: EacSession[] };
  checks: EacCheck[];
  coverage?: EacCoverage[];
}
export interface EacReport {
  reference: string;
  logs: EacEntry[];
  checked_at: number | null;
  current: boolean;
}
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 8192): v is string => typeof v === "string" && v.length <= max;
const number = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
const status = (v: unknown): v is EacStatus =>
  ["match", "mismatch", "unknown", "unsupported", "error"].includes(String(v));
const strings = (v: unknown) => Array.isArray(v) && v.length <= 16384 && v.every((s) => text(s));
const hex = (v: unknown, length: number) =>
  text(v, length) && v.length === length && /^[a-f0-9]+$/i.test(v);
const nullable = (v: unknown, check: (v: unknown) => boolean) => v === null || check(v);
const digest = (v: unknown) => object(v) && hex(v.md5, 32) && hex(v.sha256, 64) && hex(v.crc32, 8);
/** Validate the shared report envelope; no EAC interpretation or checksum calculation lives here. */
export function decodeEac(value: unknown, reference: string): EacReport {
  const fail = () => {
    throw new Error(t("Rapport EAC Aède invalide."));
  };
  if (
    !object(value) ||
    value.reference !== reference ||
    typeof value.current !== "boolean" ||
    !nullable(value.checked_at, number) ||
    !Array.isArray(value.logs) ||
    value.logs.length > 8
  )
    return fail();
  const ids = new Set<string>();
  for (const e of value.logs) {
    if (
      !object(e) ||
      !hex(e.id, 16) ||
      ids.has(String(e.id)) ||
      !text(e.name, 1024) ||
      (e.error !== undefined && !nullable(e.error, text)) ||
      !object(e.log) ||
      e.log.version !== 1 ||
      !text(e.log.encoding, 32) ||
      !text(e.log.text, 1024 * 1024) ||
      !Array.isArray(e.log.sessions) ||
      e.log.sessions.length > 16 ||
      !Array.isArray(e.checks) ||
      e.checks.length > 16384
    )
      return fail();
    ids.add(String(e.id));
    for (const s of e.log.sessions) {
      if (
        !object(s) ||
        !text(s.version) ||
        typeof s.complete !== "boolean" ||
        typeof s.supported_language !== "boolean" ||
        typeof s.range !== "boolean" ||
        !nullable(s.include_null_samples, (v) => typeof v === "boolean") ||
        !status(s.extraction) ||
        !status(s.log_checksum) ||
        !nullable(s.checksum_value, (v) => hex(v, 64)) ||
        !strings(s.settings) ||
        !strings(s.databases) ||
        !strings(s.warnings) ||
        !Array.isArray(s.tracks) ||
        s.tracks.length > 999
      )
        return fail();
      for (const tr of s.tracks)
        if (
          !object(tr) ||
          !number(tr.number) ||
          (Number(tr.number) < 1 && !s.range) ||
          !nullable(tr.filename, text) ||
          !nullable(tr.test_crc, (v) => hex(v, 8)) ||
          !nullable(tr.copy_crc, (v) => hex(v, 8)) ||
          !status(tr.test_copy) ||
          typeof tr.copy_ok !== "boolean" ||
          !nullable(tr.frames, number) ||
          !strings(tr.problems) ||
          !strings(tr.accurate_rip)
        )
          return fail();
    }
    const sessionCount = e.log.sessions.length;
    if (
      e.coverage !== undefined &&
      (!Array.isArray(e.coverage) ||
        e.coverage.length > 16 ||
        e.coverage.some(
          (c) =>
            !object(c) ||
            !number(c.session) ||
            Number(c.session) >= sessionCount ||
            !number(c.tracks) ||
            Number(c.tracks) > 99 ||
            !number(c.compared) ||
            !["matched", "different", "partial", "unsupported", "unchecked"].includes(
              String(c.status),
            ) ||
            !Array.isArray(c.missing) ||
            c.missing.length > 99 ||
            c.missing.some((n) => !number(n)),
        ))
    )
      return fail();
    for (const c of e.checks)
      if (
        !object(c) ||
        !number(c.session) ||
        Number(c.session) >= sessionCount ||
        !number(c.track) ||
        !nullable(c.id, text) ||
        !status(c.audio_crc) ||
        !nullable(c.actual_crc, (v) => hex(v, 8)) ||
        !status(c.baseline) ||
        !nullable(c.file_digest, digest) ||
        !nullable(c.reference_digest, digest) ||
        !nullable(c.flac_md5, text) ||
        !nullable(c.reason, text)
      )
        return fail();
  }
  return value as unknown as EacReport;
}
/** Older native bridges or engines omit the optional surface. Reads never start checks. */
export async function readEac(
  reference: string,
  owner: AccountSession,
  current: () => boolean,
): Promise<EacReport> {
  const empty: EacReport = { reference, logs: [], checked_at: null, current: false };
  if (!current()) return empty;
  const native = await getRuntimeInfo();
  if (!current() || !native.capabilities?.includes("eac_verification_v1")) return empty;
  const info = await requestAede<{ capabilities?: string[] }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    referenceSource(reference),
    owner,
  );
  if (!current() || !info.capabilities?.includes("eac_verification_v1")) return empty;
  const report = await requestAede<unknown>(
    "/api/v1/analysis/eac",
    { ref: reference },
    "GET",
    null,
    referenceSource(reference),
    owner,
  );
  return current() ? decodeEac(report, reference) : empty;
}
