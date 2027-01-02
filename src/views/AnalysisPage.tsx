import { missingAlbumArtist } from "../library/album-credit";
import { FlacResults } from "../components/FlacResults";
import { useViewSession } from "../navigation/ViewSession";
import { createToolPreferences } from "../library/tool-preferences";
import { AnalysisImport } from "../components/AnalysisImport";
import { SaveAnalysisImport } from "../components/SaveAnalysisImport";
import { AnalysisDocument } from "../analysis-report/AnalysisDocument";
import { locale } from "../i18n";
import { Pagination } from "../components/Pagination";
import { RefreshButton } from "../components/RefreshButton";
import { createAnalysisCoverage } from "../library/analysis-coverage-read";
import { StickyHeader } from "../components/StickyHeader";
import { AccountNotice } from "../components/AccountNotice";
import { PageLoader } from "../components/PageLoader";
import { IntegrityStatus } from "../components/IntegrityStatus";
import { Feedback } from "../components/Feedback";
import { nextCoverageSort, type CoverageColumn } from "../library/coverage-sort";
import { activeReleaseJob } from "../library/jobs";
import { batch, createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { EmptyState } from "../components/EmptyState";
import { JobControls } from "../components/JobControls";
import { AnalysisDownload } from "../components/AnalysisDownload";
import { Icon } from "../components/Icon";
import { AnalysisTableScroll } from "../components/AnalysisTableScroll";
import { AnalysisCover } from "../components/AnalysisCover";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { CoverPlay } from "../components/CoverPlay";
/** Retained-result coverage is read separately from explicit acquisition and recomputation jobs. */
export function AnalysisPage(props: { query: string }) {
  const settings = createToolPreferences();
  const library = useLibrary(),
    [imported, setImported] = createSignal<unknown[]>(),
    [sort, setSort] = useViewSession().control("analysisSort"),
    [offset, setOffset] = createSignal(0),
    [selected, setSelected] = createSignal(""),
    [notice, setNotice] = createSignal({ message: "", failure: false });
  createEffect(() => {
    void library.session();
    void library.source();
    void props.query;
    setOffset(0);
    setSelected("");
    setNotice({ message: "", failure: false });
  });
  const catalogue = createMemo(() => {
    const session = library.session();
    const source = library.source();
    return session && library.parental.available(source)
      ? { session, source, policy: library.parental.viewScope() }
      : false;
  });
  const epoch = createMemo(
    () => library.trackSources().find((row) => row.source === library.source())?.scannedAt,
  );
  const read = createAnalysisCoverage(() => {
    const scope = catalogue();
    return scope && !imported()
      ? { ...scope, offset: offset(), sort: sort(), query: props.query, epoch: epoch() }
      : false;
  }, library.tasks.jobs);
  const page = read.current;
  createEffect(() => {
    const current = page();
    if (current?.offset && current.offset >= current.total)
      setOffset(Math.floor(Math.max(0, current.total - 1) / 50) * 50);
  });
  return (
    <section class="page result-page analysis-page">
      <StickyHeader measurePageHeader>
        <div class="page-heading">
          <span>
            {t(
              imported()
                ? "Analyse importée · lecture seule"
                : "Résultats enregistrés · état du dernier catalogue",
            )}
          </span>
          <div class="analysis-page-actions">
            <AnalysisImport
              label={t("Voir une analyse FlacCompagnon")}
              onImport={(files) => {
                read.cancel();
                setImported(files);
                setNotice({ message: "", failure: false });
              }}
              onError={(message) => setNotice({ message, failure: true })}
            />
            <Show when={!imported() && catalogue()} keyed>
              {(scope) => (
                <SaveAnalysisImport
                  label={t("Importer une analyse de FlacCompagnon")}
                  owner={scope.session}
                  source={scope.source}
                  current={() => catalogue() === scope}
                  onSaved={() => void read.refetchAfterWrite()}
                />
              )}
            </Show>
            <Show when={!imported()}>
              <RefreshButton
                identity={library.session()}
                busy={read.loading()}
                disabled={!library.session() || (read.pending() && !read.loading())}
                onCancel={read.cancel}
                onRefresh={read.refetch}
              />
            </Show>
            <Show when={imported()}>
              <button
                type="button"
                class="back analysis-import-back"
                onClick={() => setImported(undefined)}
              >
                <Icon name="back" />
                {t("Retour aux analyses du catalogue")}
              </button>
            </Show>
          </div>
        </div>
      </StickyHeader>
      <Show when={settings.error()}>
        <Feedback error persistent message={settings.error()} />
      </Show>
      <Show when={notice().message}>
        <Feedback
          message={notice().message}
          error={notice().failure}
          onClose={() => setNotice({ message: "", failure: false })}
        />
      </Show>
      <Show
        when={imported()}
        fallback={
          <>
            <AccountNotice administrator />
            <Show when={!library.session()}>
              <EmptyState icon="wave">
                {t("Aucun élément enregistré dans cette rubrique.")}
              </EmptyState>
            </Show>
            <Show when={read.loading() && !page()}>
              <PageLoader inline />
            </Show>
            <Show when={read.error()}>
              <div class="missing-notice">
                <Feedback error persistent message={String(read.error())} />
                <RefreshButton
                  identity={library.session()}
                  busy={read.loading()}
                  disabled={read.pending() && !read.loading()}
                  onCancel={read.cancel}
                  onRefresh={read.refetch}
                />
              </div>
            </Show>
            <Show when={page()}>
              {(value) => (
                <>
                  <h2>{t("Votre collection")}</h2>
                  <div class="stat-tiles">
                    <For
                      each={[
                        [t("Fichiers"), value().summary.files],
                        [t("Analyses présentes"), value().summary.current],
                        [t("Analyses manquantes"), value().summary.missing],
                        [t("Analyses périmées"), value().summary.stale],
                        [t("Analyses en échec"), value().summary.failed],
                      ]}
                    >
                      {(tile) => (
                        <div>
                          <span>{tile[0]}</span>
                          <strong>{tile[1]}</strong>
                        </div>
                      )}
                    </For>
                  </div>
                  <Show
                    when={value().items.length}
                    fallback={
                      <EmptyState icon="wave">{t("Aucun album dans cette sélection.")}</EmptyState>
                    }
                  >
                    <AnalysisTableScroll>
                      <table class="analysis-table">
                        <thead>
                          <tr>
                            <For
                              each={
                                [
                                  ["title", "Album"],
                                  ["current", "Présentes"],
                                  ["missing", "Manquantes"],
                                  ["stale", "Périmées"],
                                  ["failed", "Échecs"],
                                  ["spectra", "Spectrogrammes"],
                                  ["integrity", "MD5 / CRC"],
                                ] as const
                              }
                            >
                              {([column, label]) => (
                                <th
                                  scope="col"
                                  aria-sort={
                                    sort().column === column
                                      ? sort().direction === "asc"
                                        ? "ascending"
                                        : "descending"
                                      : "none"
                                  }
                                >
                                  <button
                                    class="coverage-sort"
                                    onClick={() =>
                                      batch(() => {
                                        setOffset(0);
                                        setSort(nextCoverageSort(sort(), column as CoverageColumn));
                                      })
                                    }
                                  >
                                    {t(label)}
                                    <Show when={sort().column === column}>
                                      <Icon
                                        name={
                                          sort().direction === "asc" ? "chevron-up" : "chevron-down"
                                        }
                                      />
                                    </Show>
                                  </button>
                                </th>
                              )}
                            </For>
                            <th scope="col">{t("Actions")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={value().items}>
                            {(row) => (
                              <>
                                <tr class="coverage-row">
                                  <td>
                                    <div class="coverage-album">
                                      <AnalysisCover
                                        reference={row.reference}
                                        title={row.title}
                                        artwork={
                                          <CatalogueArtwork
                                            reference={row.reference}
                                            class="analysis-cover-artwork"
                                          />
                                        }
                                      />
                                      <div class="coverage-title">
                                        <a
                                          href={`#/album/${encodeURIComponent(row.reference)}`}
                                          title={row.title}
                                        >
                                          {row.title}
                                        </a>
                                        <small
                                          title={
                                            row.artist ??
                                            (row.compilation === undefined
                                              ? "—"
                                              : missingAlbumArtist(row))
                                          }
                                        >
                                          {row.artist ??
                                            (row.compilation === undefined
                                              ? "—"
                                              : missingAlbumArtist(row))}
                                        </small>
                                      </div>
                                    </div>
                                  </td>
                                  <td>
                                    {row.current}/{row.tracks}
                                  </td>
                                  <td>{row.missing}</td>
                                  <td classList={{ "coverage-warning": row.stale > 0 }}>
                                    {row.stale}
                                  </td>
                                  <td classList={{ "coverage-warning": row.failed > 0 }}>
                                    {row.failed}
                                  </td>
                                  <td>
                                    {row.spectra}/{row.tracks}
                                  </td>
                                  <td>
                                    <IntegrityStatus value={row.integrity} />
                                  </td>
                                  <td>
                                    <div class="coverage-actions">
                                      <button
                                        class="icon-button quiet"
                                        aria-label={t("Gérer les analyses de {0}", row.title)}
                                        aria-expanded={selected() === row.reference}
                                        title={t("Gérer les analyses de {0}", row.title)}
                                        onClick={() =>
                                          setSelected(
                                            selected() === row.reference ? "" : row.reference,
                                          )
                                        }
                                      >
                                        <Show
                                          when={activeReleaseJob(
                                            library.tasks.jobs(),
                                            row.reference,
                                          )}
                                          fallback={<Icon name="wave" />}
                                        >
                                          <span class="spinner" aria-hidden="true" />
                                        </Show>
                                      </button>
                                      <Show when={row.current === row.tracks && row.tracks > 0}>
                                        <AnalysisDownload
                                          reference={row.reference}
                                          album
                                          available
                                          onStatus={(message, failure) =>
                                            setNotice({ message, failure })
                                          }
                                        />
                                      </Show>
                                      <CoverPlay
                                        reference={row.reference}
                                        title={row.title}
                                        append
                                      />
                                    </div>
                                  </td>
                                </tr>
                                <Show when={selected() === row.reference}>
                                  <tr class="analysis-expanded">
                                    <td colSpan={8}>
                                      <p class="muted">
                                        {t(
                                          "Les analyses actuelles sont réutilisées. Le recalcul doit être demandé explicitement.",
                                        )}
                                      </p>
                                      <JobControls release={row.reference} coverage={row} />
                                    </td>
                                  </tr>
                                </Show>
                              </>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </AnalysisTableScroll>
                  </Show>
                  <Show when={value().total > 50}>
                    <Pagination
                      offset={offset()}
                      size={50}
                      total={value().total}
                      count={value().items.length}
                      busy={read.pending()}
                      onOffset={setOffset}
                    />
                  </Show>
                </>
              )}
            </Show>
          </>
        }
      >
        {(files) => (
          <AnalysisDocument
            results={FlacResults}
            files={files()}
            locale={locale()}
            translate={t}
            sections={settings.value().analysisSections}
            onSectionsChange={(analysisSections) => settings.update({ analysisSections })}
          />
        )}
      </Show>
    </section>
  );
}
