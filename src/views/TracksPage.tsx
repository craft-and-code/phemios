import { LibraryConnectionPrompt } from "../components/LibraryConnectionPrompt";
import { createSortScrollRetention } from "../navigation/sort-scroll";
import { FilterBar } from "../components/FilterBar";
import { Icon } from "../components/Icon";
import { SelectionCollection } from "../components/SelectionCollection";
import {
  createCachedTrackPages,
  trackBrowseFilter,
  cachedTrackHistogram,
  mergeTrackHistograms,
  trackCollectionExpression,
} from "../library/track-browsing";
import { sourceCapabilities } from "../library/album-visibility";
import type { Filters, Interval } from "../library/types";
import { Feedback } from "../components/Feedback";
import { restoreTrackCache } from "../library/track-recovery";
import type { SourceId } from "../library/sources";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { RefreshButton } from "../components/RefreshButton";
import { PageLoader } from "../components/PageLoader";
import { TracksHeader } from "../components/TracksHeader";
import { pageSizes } from "../library/tool-preferences";
import { Pagination } from "../components/Pagination";
import { EmptyState } from "../components/EmptyState";
import { t } from "../i18n";
import { createMemo, createSignal, For, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { publicCatalogSources, cachedTrackPage } from "../library/offline-catalog";
import { combinedTrackReader } from "../library/combined-tracks";
import type { TrackHistogram } from "../library/track-page";
import { sourceLabel } from "../library/sources";
import { createKeyedRows } from "../library/keyed-rows";
import { TrackResults } from "../components/TrackResults";
/** All catalog placements, including albumless tracks, use bounded server search pages. */
export function TracksPage(props: {
  query: string;
  filters: Filters;
  onFilters: (value: Filters) => void;
  reverse: boolean;
  onReverse: () => void;
  yearDomain: Interval;
  size: number;
  setSize: (size: number) => void;
  preferenceError: string;
  offset: number;
  setOffset: (value: number) => void;
}) {
  const library = useLibrary(),
    offset = () => props.offset,
    setOffset = props.setOffset;
  const sortScroll = createSortScrollRetention();
  const refreshIdentity = createMemo(() => ({
    local: library.localSession(),
    server: library.serverSession(),
  }));
  const sources = createMemo(() => {
    const choices = publicCatalogSources(library.publicSnapshot, library.trackSources());
    // An indexed summary cannot supply track rows after the last session closes.
    return choices.some(({ online }) => online)
      ? choices
      : choices.filter(({ snapshot }) => snapshot?.tracks !== undefined);
  });
  const [revision, setRevision] = createSignal(0),
    [retry, setRetry] = createSignal<{ source: SourceId } | false>(false);
  const recovery = createDiagnosticRead(retry, async (key, admission) => {
    const restored = await restoreTrackCache(
      key.source,
      {
        connected: !!(key.source === "local" ? library.localSession() : library.serverSession()),
        connectLocal: library.enableLocal,
        sync: library.sync,
        hasTracks: (source) => {
          const snapshot = library.publicSnapshot(source);
          const connected = source === "local" ? library.localSession() : library.serverSession();
          return !!(snapshot?.tracks || (connected && snapshot?.tracksOnDemand));
        },
        failure: library.error,
      },
      admission.current,
    );
    if (restored && admission.current()) setRevision((value) => value + 1);
  });
  const reader = createMemo(() => {
    revision();
    const choices = sources(),
      query = props.query,
      filters = { ...props.filters, query },
      reverse = props.reverse;
    const restricted =
      reverse ||
      (["years", "both"].includes(filters.mode) &&
        (filters.years[0] !== props.yearDomain[0] ||
          filters.years[1] !== props.yearDomain[1] ||
          !filters.includeUnknownYear)) ||
      (["alphabet", "both"].includes(filters.mode) &&
        (filters.alphabet[0] !== 0 || filters.alphabet[1] !== 26));
    if (!choices.length) return undefined;
    const owners = { local: library.localSession(), server: library.serverSession() };
    const cached = new Map<SourceId, ReturnType<typeof createCachedTrackPages>>();
    const browse = trackBrowseFilter(filters, reverse);
    const stamps = choices.map((choice) => {
      const revision = choice.snapshot?.catalogueOnDemand?.revision;
      // The indexed public route supplies a publication revision. Advanced search uses its
      // own private snapshot; its response currently has only the scan date.
      return !restricted && revision ? { ...choice, catalogueRevision: revision } : choice;
    });
    const read = combinedTrackReader(stamps, async (source, at, admitted) => {
      const owner = owners[source];
      const current = () =>
        admitted() &&
        owner === (source === "local" ? library.localSession() : library.serverSession());
      if (!current()) throw new Error(t("Chargement annulé."));
      const choice = choices.find((row) => row.source === source)!;
      if (choice.online && owner) {
        try {
          const capabilities = await sourceCapabilities(source, owner);
          if (!current()) throw new Error(t("Chargement annulé."));
          if (capabilities.includes("track_browse_histogram_v1")) {
            const result = await requestAede<{ tracks_revision?: string; histogram?: unknown }>(
              "/api/v1/presentation/tracks",
              {
                offset: String(at),
                limit: "50",
                browse,
                ...(at === 0 ? { histogram: "true" } : {}),
              },
              "GET",
              null,
              source,
              owner,
            );
            const expected = choice.snapshot?.catalogueOnDemand?.revision;
            if (
              (expected && result.tracks_revision !== expected) ||
              (at === 0 && result.histogram === undefined)
            )
              throw new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
            return result;
          }
          if (restricted) {
            if (!capabilities.includes("dynamic_browse_tracks"))
              throw new Error(t("Mettez à jour puis redémarrez Aède pour les filtres de pistes."));
            return await requestAede(
              "/api/me/v1/search",
              {
                expression: trackCollectionExpression(filters, reverse),
                offset: String(at),
                limit: "50",
              },
              "GET",
              null,
              source,
              owner,
            );
          }
          return await requestAede(
            "/api/v1/presentation/tracks",
            { offset: String(at), limit: "50", q: query },
            "GET",
            null,
            source,
            owner,
          );
        } catch (failure) {
          if (!current()) throw failure;
          if (!choice.snapshot?.tracks) throw failure;
        }
      }
      const snapshot = choice.snapshot;
      if (!snapshot?.tracks) return cachedTrackPage(snapshot, query, at);
      let readCached = cached.get(source);
      if (!readCached) {
        readCached = createCachedTrackPages(snapshot.tracks, snapshot.albums, filters, reverse);
        cached.set(source, readCached);
      }
      return { ...readCached(at), offset: at, limit: 50, scanned_at: snapshot.scannedAt };
    });
    return async (offset: number, size: number, current: () => boolean) => ({
      ...(await read(offset, size, current)),
      cached: [...cached.keys()],
    });
  });
  const selection = createMemo(() =>
    JSON.stringify([
      library.parental.viewScope(),
      trackCollectionExpression({ ...props.filters, query: props.query }, props.reverse),
      sources().map(({ source, snapshot, online, identity }) => [
        source,
        online ? identity : [snapshot?.server, snapshot?.accountId],
      ]),
      offset(),
      props.size,
    ]),
  );
  const window = createMemo(() => ({ selection: selection(), owner: refreshIdentity() }));
  const histogramPublication = createMemo(() =>
    JSON.stringify([
      library.parental.viewScope(),
      sources().map(({ source, snapshot }) => [
        source,
        snapshot?.server,
        snapshot?.accountId,
        snapshot?.catalogueOnDemand?.revision ?? snapshot?.scannedAt,
      ]),
    ]),
  );
  const histogramScope = createMemo(() => ({
    owner: refreshIdentity(),
    publication: histogramPublication(),
  }));
  const [confirmedBins, setConfirmedBins] = createSignal<{
    scope: ReturnType<typeof histogramScope>;
    bins: ReadonlyMap<SourceId, TrackHistogram> | undefined;
  }>();
  const read = createDiagnosticRead(
    () =>
      reader()
        ? {
            read: reader()!,
            offset: offset(),
            size: props.size,
            window: window(),
            histogramScope: histogramScope(),
          }
        : false,
    async (key, admission) => {
      const result = await key.read(key.offset, key.size, admission.current);
      if (admission.current() && result.histograms) {
        setConfirmedBins((previous) => ({
          scope: key.histogramScope,
          bins: new Map([
            ...(previous?.scope === key.histogramScope ? (previous.bins ?? []) : []),
            ...result.histograms!,
          ]),
        }));
      }
      return result;
    },
    { retainWithin: (key) => key.window, retainOnError: true },
  );
  const page = read.current;
  const total = () => {
    const result = page();
    return result && result.unavailable.length < sources().length ? result.total : undefined;
  };
  const showPagination = () =>
    (total() ?? 0) > 0 ||
    // A failed or cancelled page must not strand the listener past the first page.
    ((read.pending() || (offset() > 0 && total() === undefined)) &&
      sources().some(({ online, snapshot }) => online || !!snapshot?.tracks?.length));
  const rows = createKeyedRows(
    () => page()?.items ?? [],
    (track) => track.reference,
  );
  const pageTotal = createMemo(() => {
    const value = total();
    return value === undefined ? {} : { total: value };
  });
  const histogram = createMemo(() => {
    const confirmed = confirmedBins();
    const indexedBins = confirmed?.scope === histogramScope() ? confirmed.bins : undefined;
    return mergeTrackHistograms(
      sources().flatMap(({ source, snapshot }) => {
        const indexed = indexedBins?.get(source);
        if (indexed) return [indexed];
        return snapshot?.tracks
          ? [
              cachedTrackHistogram(snapshot.tracks, snapshot.albums, {
                ...props.filters,
                query: props.query,
              }),
            ]
          : [];
      }),
    );
  });
  return (
    <section class="page result-page tracks-page" data-sort-scope>
      <TracksHeader
        identity={refreshIdentity()}
        filters={
          <FilterBar
            yearDomain={props.yearDomain}
            value={props.filters}
            setValue={props.onFilters}
            histogram={histogram()}
            countLabel={t("pistes")}
            resultCount={total()}
            hasUnknownYear
          />
        }
        total={total()}
        offset={offset()}
        size={props.size}
        sizes={pageSizes}
        busy={recovery.loading() || read.loading()}
        pending={recovery.pending() || read.pending()}
        onCancel={() => {
          recovery.cancel();
          read.cancel();
        }}
        onSize={props.setSize}
        onRefresh={() => {
          const missing = page()?.unavailable[0];
          if (missing) setRetry({ source: missing.source });
          else setRevision((value) => value + 1);
        }}
      >
        <div class="catalog-actions">
          <button
            class="icon-button"
            type="button"
            aria-label={t("Inverser l’ordre des pistes")}
            title={t("Inverser l’ordre des pistes")}
            aria-pressed={props.reverse}
            onPointerDown={sortScroll.capture}
            onKeyDown={sortScroll.capture}
            onClick={(event) => sortScroll.run(event, props.onReverse)}
          >
            <Icon name="sort" />
          </button>
          <SelectionCollection
            expression={trackCollectionExpression(props.filters, props.reverse)}
            disabled={!page()?.total}
          />
        </div>
      </TracksHeader>
      <div class="tracks-results" data-sort-scroll>
        <Show when={props.preferenceError}>
          <Feedback error message={props.preferenceError} />
        </Show>
        <Show when={!library.restoringSessions() && !library.busy() && !reader()}>
          <Show
            when={library.localSession() || library.serverSession()}
            fallback={<LibraryConnectionPrompt />}
          >
            <EmptyState icon="list">{t("Aucune piste dans cette recherche.")}</EmptyState>
          </Show>
        </Show>
        <Feedback error inline persistent message={recovery.error() || read.error()} />
        <Show when={(library.restoringSessions() || library.busy() || read.loading()) && !page()}>
          <PageLoader inline label={t("Chargement des pistes…")} />
        </Show>
        <Show when={page()}>
          {(value) => (
            <>
              <For each={value().unavailable}>
                {(issue) => (
                  <div class="track-recovery-row">
                    <Feedback
                      error
                      persistent
                      message={`${sourceLabel(issue.source)} · ${issue.error.replace(/^Error: /, "")}`}
                    />
                    <RefreshButton
                      identity={refreshIdentity()}
                      label={t("Synchroniser la bibliothèque")}
                      busy={recovery.loading()}
                      disabled={
                        (library.busy() && !recovery.loading()) ||
                        (recovery.pending() && !recovery.loading())
                      }
                      onCancel={recovery.cancel}
                      onRefresh={() => setRetry({ source: issue.source })}
                    />
                  </div>
                )}
              </For>
              <Show when={props.query.trim() && value().cached.length}>
                <p class="notice">
                  {t("Recherche hors connexion : titres des pistes et des albums enregistrés.")}
                </p>
              </Show>
              <Show when={total() !== undefined && !value().items.length}>
                <EmptyState icon="list">{t("Aucune piste dans cette recherche.")}</EmptyState>
              </Show>
              <ol class="track-list">
                <For each={rows.keys()}>
                  {(reference, index) => {
                    const track = rows.row(reference);
                    return (
                      <TrackResults
                        track={track()}
                        number={offset() + index() + 1}
                        origin
                        onPlay={() => void library.player.startReference(reference)}
                        context={
                          <>
                            <Show when={track().release} fallback={t("Sans album")}>
                              {(reference) => (
                                <a href={`#/album/${encodeURIComponent(reference())}`}>
                                  {track().album_title}
                                </a>
                              )}
                            </Show>
                            <Show when={track().disc_no}>
                              {" "}
                              {t("· CD")} {track().disc_no}
                            </Show>
                            <Show when={track().track_no}>
                              {" "}
                              {t("· Piste")} {track().track_no}
                            </Show>
                          </>
                        }
                      />
                    );
                  }}
                </For>
              </ol>
            </>
          )}
        </Show>
      </div>
      <Show when={showPagination()}>
        <Pagination
          offset={offset()}
          size={props.size}
          {...pageTotal()}
          count={page()?.items.length ?? 0}
          compact={!page()?.items.length}
          busy={recovery.pending() || read.pending()}
          onOffset={setOffset}
        />
      </Show>
    </section>
  );
}
