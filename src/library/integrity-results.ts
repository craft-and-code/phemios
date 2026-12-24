import { t } from "../i18n";
import type { Job } from "./jobs";
/** Aède track keys are literal file paths; unwrap only Phémios's leading source qualifier. */
export function integrityPath(reference: string): string | undefined {
  if (!reference.startsWith("track:")) return;
  let path = reference.slice(6);
  for (const prefix of ["@phemios/local/", "@phemios/server/"])
    if (path.startsWith(prefix)) {
      path = path.slice(prefix.length);
      break;
    }
  if (path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\")) return path;
}
export interface IntegrityResult {
  status: "ok" | "ko" | "no_hash";
  verifier: string;
  message?: string;
}
/** Prefer a complete final report; retain valid partial verdicts alongside a final error. */
export function readIntegrityJobResults(job: Job, paths: readonly string[]) {
  let error = "";
  if (job.status === "completed" || job.status === "failed") {
    if (job.result) {
      try {
        return { verdicts: parseIntegrityResults(job.result, paths), error };
      } catch (failure) {
        error = String(failure);
      }
    } else {
      error = job.error?.message || t("Résultat d’intégrité Aède invalide ou incomplet.");
    }
  }
  if (job.status !== "queued" && job.partial_result) {
    try {
      return { verdicts: parseIntegrityResults(job.partial_result, paths, true), error };
    } catch (failure) {
      error ||= String(failure);
    }
  }
  return { verdicts: undefined, error };
}
/** Exact current files must all be represented; truncated/foreign output never becomes a verdict. */
export function parseIntegrityResults(
  output: NonNullable<Job["result"]>,
  paths: readonly string[],
  partial = false,
) {
  const invalid = () => new Error(t("Résultat d’intégrité Aède invalide ou incomplet."));
  if (
    output.output_truncated ||
    (partial && (![0, 1].includes(output.exit_code) || output.stderr !== "")) ||
    output.stdout.length > 65536 ||
    !Number.isSafeInteger(output.exit_code) ||
    output.exit_code < 0 ||
    output.exit_code > 255
  )
    throw invalid();
  const report = JSON.parse(output.stdout) as { version?: unknown; files?: unknown };
  const expected = new Set(paths);
  if (
    !report ||
    report.version !== 1 ||
    !Array.isArray(report.files) ||
    (partial && !report.files.length) ||
    (partial ? report.files.length > expected.size : report.files.length !== expected.size) ||
    !expected.size ||
    paths.some((path) => !path)
  )
    throw invalid();
  const results = new Map<string, IntegrityResult>();
  for (const value of report.files) {
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.path !== "string" ||
      !expected.has(value.path) ||
      results.has(value.path) ||
      !["ok", "ko", "no_hash"].includes(value.status) ||
      typeof value.verifier !== "string" ||
      !value.verifier.trim() ||
      value.verifier.length > 256 ||
      (value.message !== undefined &&
        (typeof value.message !== "string" || value.message.length > 4096))
    )
      throw invalid();
    results.set(value.path, {
      status: value.status,
      verifier: value.verifier,
      ...(value.message === undefined ? {} : { message: value.message }),
    });
  }
  if ((output.exit_code === 0) !== ![...results.values()].some((value) => value.status === "ko"))
    throw invalid();
  return results;
}
