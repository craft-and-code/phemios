import { webEnabled, webMode } from "../web/runtime";
import { RefreshButton } from "../components/RefreshButton";
import { StickyHeader } from "../components/StickyHeader";
import { DownloadButton } from "../components/DownloadButton";
import { StatisticsContent } from "../components/StatisticsContent";
import { Feedback } from "../components/Feedback";
import { exportStatistics, hasWebServices } from "../platform/desktop";
import { csvDocument, statisticsCsv, type CsvRow } from "../library/statistics-csv";
import { locale } from "../i18n";
import { t } from "../i18n";
import { createEffect, on, onCleanup, createMemo, createSignal, For, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { statisticsSelection } from "../library/statistics-navigation";
import { browseArtists } from "../library/selection";
import { requestAede } from "../platform/desktop";
import {
  statisticsCompleteness,
  statisticsReader,
  statisticsTotals,
  parseDiagnosis,
  numberLabel,
  bytesLabel,
  durationLabel,
  type Bucket,
  type Page,
} from "../library/statistics";
import { StatisticsTable, type StatRow } from "../components/StatisticsTable";
import { StatValue } from "../components/StatValue";
/** Server totals stay distinct from public snapshot coverage and current-owner annotations. */
export function StatisticsPage(props: {
  onBrowse: (selection: NonNullable<ReturnType<typeof statisticsSelection>>) => void;
}) {
  const library = useLibrary(),
    [refresh, setRefresh] = createSignal(0),
    [exporting, setExporting] = createSignal(false),
    [exportStatus, setExportStatus] = createSignal(""),
    [exportError, setExportError] = createSignal("");
  const exportScope = createMemo(() => ({
    session: library.session(),
    source: library.source(),
    visibility: library.parental.viewScope(),
  }));
  const readAllowed = createMemo(() => library.parental.available(exportScope().source));
  const diagnosisAllowed = createMemo(
    () => readAllowed() && !library.parental.status(exportScope().source)?.policy.enabled,
  );
  const reader = createMemo(() => {
    refresh();
    const scope = exportScope();
    const { session, source } = scope;
    if (!session || !readAllowed()) return undefined;
    return statisticsReader(async (offset) => {
      if (scope !== exportScope()) throw new Error(t("Session invalide."));
      return requestAede(
        "/api/v1/stats",
        { offset: String(offset), limit: "50" },
        "GET",
        null,
        source,
        session,
      );
    });
  });
  const report = createDiagnosticRead(
    () => {
      const read = reader();
      return read ? { read, owner: exportScope() } : false;
    },
    async (key) => ({ value: await key.read(0), read: key.read }),
    { retainWithin: (key) => key.owner, retainOnError: true },
  );
  const diagnosisScope = createMemo(() => {
    const scope = exportScope();
    return scope.session && diagnosisAllowed() && !(webEnabled() && webMode() === "demo")
      ? { session: scope.session, source: scope.source, owner: scope, refresh: refresh() }
      : false;
  });
  const doctor = createDiagnosticRead(
    diagnosisScope,
    async ({ source, session }) =>
      parseDiagnosis(
        await requestAede("/api/v1/doctor", { limit: "1" }, "GET", null, source, session),
      ),
    { retainWithin: (key) => key.owner, retainOnError: true },
  );
  const loading = () => report.loading() || doctor.loading();
  const principals = createMemo(() => browseArtists(library.artists(), library.albums()));
  const currentReport = () => report.current()?.value;
  const activeReader = () => report.current()!.read;
  const bucket = (
    page: Page<Bucket>,
    weight = true,
    kind?: "country" | "decade",
  ): Page<StatRow> => ({
    ...page,
    items: page.items.map((row) => {
      const selection = kind ? statisticsSelection(kind, row.label, library.artists()) : undefined;
      return {
        label: row.label,
        count: row.count,
        ...(weight ? { extra: bytesLabel(row.bytes) } : {}),
        ...(selection
          ? { browse: { href: `#/${selection.section}`, select: () => props.onBrowse(selection) } }
          : {}),
      };
    }),
  });
  const cachedTotals = () =>
    [
      [t("Albums du cache"), library.albums().length],
      [t("Artistes d’album du cache"), principals().length],
      [t("Participants du cache"), library.artists().length],
    ] as const;
  const tiles = () => {
    const value = currentReport();
    return value
      ? statisticsTotals(value).map(([label, measure, unit]) => [
          label,
          unit === "ms"
            ? durationLabel(measure)
            : unit === "bytes"
              ? bytesLabel(measure)
              : numberLabel(measure),
        ])
      : cachedTotals().map(([label, measure]) => [label, numberLabel(measure)]);
  };
  const diagnosisTiles = createMemo(() => {
    const result = doctor.current();
    return result
      ? ([
          [t("Erreurs"), result.summary.error],
          [t("Avertissements"), result.summary.warning],
          [t("Informations"), result.summary.info],
          [t("Fichiers non vérifiés"), result.unverified_files],
          [t("Analyses en attente"), result.pending_analyses],
        ] as const)
      : [];
  });
  const cacheTiles = createMemo(
    () =>
      [
        [t("Albums sans année"), library.albums().filter((album) => album.year === null).length],
        [
          t("Artistes d’album sans origine"),
          principals().filter((artist) => artist.country === null).length,
        ],
        [t("Biographies récupérées"), principals().filter((artist) => !!artist.biography).length],
        [t("Bannières disponibles"), principals().filter((artist) => artist.media?.banner).length],
        [
          t("Arrière-plans disponibles"),
          principals().filter((artist) => artist.media?.background).length,
        ],
        [
          t("Portraits disponibles"),
          principals().filter((artist) => artist.media?.portrait).length,
        ],
        [t("Images chargées"), library.mediaProgress()[0] - library.mediaErrors()],
        [t("Images indisponibles"), library.mediaErrors()],
      ] as const,
  );
  createEffect(
    on(exportScope, () => {
      setExporting(false);
      setExportStatus("");
      setExportError("");
    }),
  );
  let mounted = true;
  onCleanup(() => {
    mounted = false;
  });
  async function downloadCsv() {
    if (exporting()) return;
    const scope = exportScope(),
      read = reader();
    if (scope.session && !read) return;
    const current = () => mounted && scope === exportScope();
    const countRows = (section: string, measures: readonly (readonly [string, number])[]) =>
      measures.map<CsvRow>(([label, value]) => [section, label, value, "count"]);
    const extra = [
      ...(!read ? countRows(t("Votre collection"), cachedTotals()) : []),
      ...countRows(t("Intégrité et analyses enregistrées"), diagnosisTiles()),
      ...countRows(t("Couverture du cache local"), cacheTiles()),
    ];
    setExporting(true);
    setExportStatus("");
    setExportError("");
    try {
      const document = read ? await statisticsCsv(read, extra, current) : csvDocument(extra);
      if (!current()) throw new Error(t("Session invalide."));
      const path = await exportStatistics(document, scope.source, scope.session ?? undefined);
      if (path && current()) {
        setExportStatus(t("CSV enregistré : {0}", path));
        return true;
      }
      return false;
    } catch (failure) {
      if (current()) setExportError(String(failure));
      return false;
    } finally {
      if (current()) setExporting(false);
    }
  }
  return (
    <section class="page statistics-page">
      <StickyHeader>
        <div class="statistics-heading">
          <p>
            {t(
              "Ensemble de la bibliothèque · les filtres du catalogue ne modifient pas ces chiffres.",
            )}
          </p>
          <div class="settings-actions">
            <DownloadButton
              label={t("Télécharger toutes les statistiques en CSV")}
              icon="file-download"
              identity={exportScope()}
              disabled={loading() || (!!library.session() && !reader()) || !hasWebServices()}
              busy={exporting()}
              onClick={downloadCsv}
            />
            <RefreshButton
              identity={exportScope()}
              busy={loading()}
              disabled={
                !library.session() ||
                ((report.pending() || doctor.pending()) && !report.loading() && !doctor.loading())
              }
              onCancel={() => {
                report.cancel();
                doctor.cancel();
              }}
              onRefresh={() => setRefresh((value) => value + 1)}
            />
          </div>
        </div>
      </StickyHeader>
      <Show when={exportStatus()}>
        <Feedback message={exportStatus()} onClose={() => setExportStatus("")} />
      </Show>
      <Show when={exportError()}>
        <Feedback error message={exportError()} onClose={() => setExportError("")} />
      </Show>
      <Show when={!library.session()}>
        <p class="notice account-notice">
          {t(
            "Vue du cache public. Connectez Aède pour consulter les mesures détaillées, la durée et l’espace disque.",
          )}{" "}
        </p>
      </Show>
      <StatisticsContent busy={report.loading()} ready={!!currentReport()}>
        <Show when={report.error()}>
          <Feedback error persistent message={String(report.error())} />
        </Show>
        <h2>{t("Votre collection")}</h2>
        <div class="stat-tiles">
          <For each={tiles()}>
            {(tile) => (
              <div>
                <span>{tile[0]}</span>
                <StatValue value={tile[1]} />
              </div>
            )}
          </For>
        </div>
        <Show when={diagnosisScope()}>
          <section>
            <h2>{t("Intégrité et analyses enregistrées")}</h2>
            <Show when={doctor.error()}>
              <Feedback error persistent message={String(doctor.error())} />
            </Show>
            <Show when={diagnosisTiles().length > 0}>
              <div class="stat-tiles">
                <For each={diagnosisTiles()}>
                  {(item) => (
                    <div>
                      <span>{item[0]}</span>
                      <StatValue value={numberLabel(item[1])} />
                    </div>
                  )}
                </For>
              </div>
            </Show>
            <small>
              {t(
                "Lecture des résultats existants ; aucun contrôle audio ni analyse n’est lancé.",
              )}{" "}
            </small>
          </section>
        </Show>
        <section>
          <h2>{t("Couverture du cache local")}</h2>
          <div class="stat-tiles">
            <For each={cacheTiles()}>
              {(item) => (
                <div>
                  <span>{item[0]}</span>
                  <StatValue value={numberLabel(item[1])} />
                </div>
              )}
            </For>
          </div>
        </section>
        <Show when={currentReport()}>
          {(value) => (
            <>
              <p class="muted">
                <Show when={!(webEnabled() && webMode() === "demo")}>
                  {t("Catalogue scanné le")}{" "}
                  {new Date(value().scanned_at * 1000).toLocaleString(locale())}
                </Show>
                {t(". Les artistes crédités comprennent aussi les interprètes et auteurs.")}{" "}
              </p>
              <section class="stat-completeness">
                <h2>{t("Complétude des métadonnées")}</h2>
                <div class="stat-tiles">
                  <For each={statisticsCompleteness(value())}>
                    {(item) => (
                      <div>
                        <span>{item[0]}</span>
                        <strong>
                          {(item[1] * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })} %
                        </strong>
                        <progress max="1" value={item[1]} />
                      </div>
                    )}
                  </For>
                </div>
                <small>
                  {t(
                    "Présence de métadonnées dans Aède ; une pochette référencée peut rester illisible sur disque.",
                  )}{" "}
                </small>
              </section>
              <div class="stat-tables">
                <StatisticsTable
                  title={t("Formats")}
                  unit={t("Fichiers et taille")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => bucket(report.by_codec)}
                />
                <StatisticsTable
                  title={t("Qualité des fichiers")}
                  unit={t("Caractéristiques encodées ; ne certifie pas la qualité de la source")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => bucket(report.by_quality)}
                />
                <StatisticsTable
                  title={t("Fréquences d’échantillonnage")}
                  unit={t("Fichiers et taille")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => bucket(report.by_sample_rate)}
                />
                <StatisticsTable
                  title={t("Décennies")}
                  unit={t("Albums et taille")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => bucket(report.by_decade, true, "decade")}
                />
                <StatisticsTable
                  title={t("Pays et régions")}
                  unit={t("Artistes dont l’origine est connue dans Aède")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => bucket(report.by_country, false, "country")}
                />
                <StatisticsTable
                  title={t("Rôles dans les crédits")}
                  unit={t("Crédits ; nombre d’artistes par rôle")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => ({
                    ...report.roles,
                    items: report.roles.items.map((row) => ({
                      label: row.role,
                      count: row.credits,
                      extra: t("{0} artistes", numberLabel(row.artists)),
                    })),
                  })}
                />
                <StatisticsTable
                  title={t("Artistes les plus présents")}
                  unit={t("Pistes créditées")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => ({
                    ...report.top.artists,
                    items: report.top.artists.items.map((row) => ({
                      label: row.name,
                      count: row.tracks,
                      reference: row.reference,
                    })),
                  })}
                />
                <StatisticsTable
                  title={t("Auteurs les plus présents")}
                  unit={t("Pistes créditées")}
                  first={value()}
                  read={activeReader()}
                  rows={(report) => ({
                    ...report.top.writers,
                    items: report.top.writers.items.map((row) => ({
                      label: row.name,
                      count: row.tracks,
                      reference: row.reference,
                    })),
                  })}
                />
              </div>
            </>
          )}
        </Show>
      </StatisticsContent>
    </section>
  );
}
