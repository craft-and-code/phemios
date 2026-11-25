import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";

import { creditAuditStatuses, type CreditStatus } from "./credit-audit-model";
export { creditAuditLabels, creditAuditStatuses, type CreditStatus } from "./credit-audit-model";
type Counts = Record<CreditStatus | "total", number>;
type Audit = {
  recordings: Counts;
  editions: Counts;
  total: number;
  offset: number;
  limit: number;
  items: {
    reference: string;
    title: string;
    artist: string | null;
    artist_reference?: string | null;
    recordings: Counts;
    edition_status: CreditStatus;
  }[];
};

/** Read the selected account’s audit, including unfiltered totals on every page. */
export async function readCreditAudit(
  owner: AccountSession,
  source: SourceId,
  current: () => boolean,
  {
    status = "",
    offset = 0,
    limit = 50,
  }: { status?: CreditStatus | ""; offset?: number; limit?: number } = {},
) {
  const info = await requestAede<{ capabilities?: string[] }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return undefined;
  if (!info.capabilities?.includes("credit_audit_v1"))
    throw new Error(t("Mettez à jour puis redémarrez Aède pour afficher l’audit des crédits."));
  const result = await requestAede<Audit>(
    "/api/v1/credit-audit",
    {
      offset: String(offset),
      limit: String(limit),
      ...(status ? { status } : {}),
    },
    "GET",
    null,
    source,
    owner,
  );
  const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
  const counts = (values: Counts) =>
    values &&
    [values.total, ...creditAuditStatuses.map((key) => values[key])].every(count) &&
    creditAuditStatuses.reduce((sum, key) => sum + values[key], 0) === values.total;
  if (
    !result ||
    !counts(result.recordings) ||
    !counts(result.editions) ||
    !count(result.total) ||
    result.offset !== offset ||
    result.limit !== limit ||
    !Array.isArray(result.items) ||
    result.items.length !== Math.min(limit, Math.max(0, result.total - offset)) ||
    result.items.some(
      (row) =>
        !row ||
        typeof row.reference !== "string" ||
        !row.reference.startsWith("release:") ||
        referenceSource(row.reference) !== source ||
        typeof row.title !== "string" ||
        !(row.artist === null || typeof row.artist === "string") ||
        (row.artist_reference != null &&
          (typeof row.artist_reference !== "string" ||
            !row.artist_reference.startsWith("artist:") ||
            referenceSource(row.artist_reference) !== source)) ||
        !creditAuditStatuses.includes(row.edition_status) ||
        !counts(row.recordings),
    )
  ) {
    throw new Error(t("Réponse Aède invalide."));
  }
  return result;
}
