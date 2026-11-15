import { createMemo, type Accessor } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { parseCoverage } from "./analysis-coverage";
import type { CoverageSort } from "./coverage-sort";
import { createDiagnosticRead } from "./diagnostic-read";
import type { Job } from "./jobs";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";

interface CoverageScope {
  session: AccountSession;
  source: SourceId;
  offset: number;
  epoch?: number | undefined;
  sort: CoverageSort;
  query: string;
}

/** Retained coverage refreshes on catalogue changes or completed jobs from its own library. */
export function createAnalysisCoverage(
  scope: Accessor<CoverageScope | false>,
  jobs: Accessor<readonly Job[]>,
) {
  const held = createMemo(scope);
  const completed = createMemo(() => {
    const current = held();
    if (!current) return "";
    return jobs()
      .filter((job) => (job.source ?? "server") === current.source && job.status === "completed")
      .map((job) => job.task_id)
      .sort((a, b) => a - b)
      .join(",");
  });
  return createDiagnosticRead(
    () => {
      const current = held();
      return current && { ...current, completed: completed() };
    },
    async (key, admission) => {
      const capabilities = await sourceCapabilities(key.source, key.session);
      if (!admission.current()) return;
      if (!capabilities.includes("analysis_coverage"))
        throw Error(
          t("Mettez à jour puis redémarrez Aède pour afficher la couverture des analyses."),
        );
      if (
        !capabilities.includes("analysis_coverage_sort") ||
        (key.sort.column === "integrity" && !capabilities.includes("analysis_integrity"))
      )
        throw Error(t("Mettez à jour puis redémarrez Aède pour trier les analyses."));
      const raw = await requestAede(
        "/api/v1/presentation/analysis",
        {
          offset: String(key.offset),
          limit: "50",
          q: key.query,
          sort: key.sort.column,
          direction: key.sort.direction,
        },
        "GET",
        null,
        key.source,
        key.session,
      );
      if (!admission.current()) return;
      const page = parseCoverage(raw, key.offset, key.epoch);
      if (page.items.some(({ reference }) => referenceSource(reference) !== key.source))
        throw Error(t("Couverture des analyses invalide."));
      return page;
    },
    { retainOnError: true },
  );
}
