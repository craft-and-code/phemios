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
  const value = await requestAede<{ reference?: unknown; report_present?: unknown }>(
    "/api/admin/v1/analysis/import",
    { ref: reference },
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return;
  if (value.reference !== reference || typeof value.report_present !== "boolean")
    throw Error(t("Disponibilité du rapport invalide. Actualisez l’album."));
  return { supported: true, reportPresent: value.report_present };
}
