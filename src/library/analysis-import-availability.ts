import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { t } from "../i18n";
/** Aède owns report discovery; missing capability is unknown, never an absent report. */
export async function analysisImportAvailability(
  reference: string,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  const status = await requestAede<{ capabilities?: string[] }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return;
  if (!status.capabilities?.includes("analysis_import_status_v1"))
    return { supported: false, reportPresent: false };
  const value = await requestAede<{
    reference?: unknown;
    report_present?: unknown;
    folder_available?: unknown;
  }>("/api/admin/v1/analysis/import", { ref: reference }, "GET", null, source, owner);
  if (!current()) return;
  if (
    value.reference !== reference ||
    typeof value.report_present !== "boolean" ||
    (value.folder_available !== undefined && typeof value.folder_available !== "boolean") ||
    (value.folder_available === false && value.report_present)
  )
    throw Error(t("Disponibilité du rapport invalide. Actualisez l’album."));
  return {
    supported: true,
    reportPresent: value.report_present,
    folderAvailable: value.folder_available,
  };
}
