import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";

export const creditAuditLabels = {
  credited: "Avec crédits",
  waiting: "Recherche à faire",
  unidentified: "Identifiant MusicBrainz manquant",
  empty: "Aucun crédit trouvé sur MusicBrainz",
  untrusted: "Source à vérifier",
} as const;
export type CreditStatus = keyof typeof creditAuditLabels;
export const creditAuditStatuses = Object.keys(creditAuditLabels) as CreditStatus[];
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
        !creditAuditStatuses.includes(row.edition_status) ||
        !counts(row.recordings),
    )
  ) {
    throw new Error(t("Réponse Aède invalide."));
  }
  return result;
}
