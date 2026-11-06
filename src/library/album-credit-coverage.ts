import { t } from "../i18n";
import { record } from "./track-page";

export const coverageLabels = {
  credited: "Avec crédits",
  empty: "Recherche terminée sans crédit",
  waiting: "Recherche à faire",
  untrusted: "Identité à vérifier",
  unidentified: "Sans identifiant MusicBrainz",
} as const;
type CoverageStatus = keyof typeof coverageLabels;
export const coverageStatuses = Object.keys(coverageLabels) as CoverageStatus[];

/** The server counts distinct recordings and keeps the edition lookup independent. */
export function parseAlbumCreditCoverage(value: unknown, reference: string) {
  if (value === undefined) return undefined;
  const row = record(value);
  if (row.reference !== reference || row.edition === undefined) return undefined;
  const edition = record(row.edition);
  if (edition.credit_coverage === undefined) return undefined;
  const coverage = record(edition.credit_coverage),
    counts = record(coverage.recordings);
  const invalid = () => Error(t("Couverture des crédits Aède invalide."));
  const count = (value: unknown) => {
    if (!Number.isSafeInteger(value) || Number(value) < 0) throw invalid();
    return Number(value);
  };
  const statuses = coverageStatuses.map((key) => ({ key, count: count(counts[key]) }));
  const total = count(counts.total);
  const status = coverageStatuses.find((key) => key === coverage.edition_status);
  if (!status || statuses.reduce((sum, item) => sum + item.count, 0) !== total) throw invalid();
  return {
    total,
    credited: count(counts.credited),
    statuses,
    status,
    manual: count(coverage.manual_edition_credits),
  };
}
