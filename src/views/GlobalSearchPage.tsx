import { IconButton } from "../../packages/ui/IconButton";
import { TidalAlbums, type TidalLibrary } from "../components/TidalAlbums";
import { radioBrowseSession } from "../radio/browse-session";
import { GlobalSearchArtwork } from "../components/GlobalSearchArtwork";
import { CatalogueArtwork, queueSearchArtwork } from "../components/CatalogueArtwork";
import { SelectionCollection } from "../components/SelectionCollection";
import { collectionSearchInput } from "../library/search-input";
import { SearchPlaylistRow } from "../components/SearchPlaylistRow";
import { EmptyState } from "../components/EmptyState";
import { webEnabled } from "../web/runtime";
import { RadioStationGallery } from "../components/RadioStationGallery";
import { loadRadioLogo } from "../radio/logo-provider";
import { readLibrarySelection } from "../library/selection-read";
import { batch, createMemo, createResource, createSignal, For, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { useViewSession } from "../navigation/ViewSession";
import {
  searchEngines,
  globalKinds,
  isMusicSearchKind,
  collectionResultKinds,
  searchKinds,
  type SearchKind,
  type GlobalReply,
  type GlobalKind,
} from "../library/global-search";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  requestAede,
  searchRadio,
  browsePodcastDirectory,
  hasWebServices,
  getRuntimeInfo,
} from "../platform/desktop";
import { parsePodcastDirectory } from "../podcasts/directory";
import { parseStations } from "../radio/directory";
import { sourceLabel, type SourceId } from "../library/sources";
import { ChoiceChips } from "../components/ChoiceChips";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { GlobalSearchResults } from "../components/GlobalSearchResults";
import { CoverPlay } from "../components/CoverPlay";
import { Icon } from "../components/Icon";
import { Feedback } from "../components/Feedback";
import { PageLoader } from "../components/PageLoader";
import { PodcastGallery } from "../components/PodcastGallery";
import { searchQueue } from "../library/queue-search";
import { t } from "../i18n";
const labels = {
  artists: "Artistes",
  albums: "Albums",
  tracks: "Pistes",
  collections: "Collections",
  works: "Œuvres",
  recordings: "Enregistrements",
  release_groups: "Groupes d’éditions",
  m3u: "Listes de lecture M3U",
  radio: "Radios",
  podcasts: "Podcasts",
} as const;
/** Global results have their own route; neither its query nor its paging mutates the origin view filter. */
export function GlobalSearchPage(props: {
  query: string;
  initialSource?: SourceId | undefined;
  tidal?: TidalLibrary | undefined;
  onNavigate: (hash: string) => void;
}) {
  const [runtime] = createResource(getRuntimeInfo);
  const supported = () =>
    webEnabled() || runtime()?.capabilities?.includes("global_search_v1") === true;
  const library = useLibrary(),
    session = useViewSession();
  const [readKind, setKind] = session.control("searchKind"),
    [readSource, setSource] = session.control("searchSource"),
    [readExternal, setExternal] = session.control("searchExternal");
  const rule = createMemo(() => collectionSearchInput(props.query));
  const kind = createMemo(() => rule()?.kind ?? readKind()),
    source = createMemo(() => props.initialSource ?? readSource()),
    external = createMemo(readExternal);
  const [pages, setPages] = createSignal<Record<string, number>>({});
  const [tidalRevision, setTidalRevision] = createSignal(0);
  const query = () => rule()?.query ?? props.query.trim();
  const tidalQuery = createMemo(() => {
    const text = query();
    return props.tidal?.catalogue &&
      !props.initialSource &&
      source() === "all" &&
      !rule() &&
      (kind() === "all" || kind() === "albums") &&
      text &&
      [...text].length <= 256 &&
      !/[\p{Cc}]/u.test(text)
      ? text
      : undefined;
  });
  const music = () => kind() === "all" || globalKinds.includes(kind() as GlobalKind);
  const musicKind = (): GlobalKind | "all" => (music() ? (kind() as GlobalKind | "all") : "all");
  const providerKey = (name: string) => `${query()}:${source()}:${name}`;
  const providerOffset = (name: string) => pages()[providerKey(name)] ?? 0;
  const setProviderOffset = (name: string, value: number) =>
    setPages((previous) => ({ ...previous, [providerKey(name)]: value }));
  const chooseKind = (value: string | null | undefined) => {
    const next = (value || "all") as SearchKind | "all";
    batch(() => {
      if (next === "radio" || next === "podcasts") setExternal(true);
      setKind(next);
    });
  };
  const pageKey = () => `${query()}:${kind()}:${source()}`;
  const offset = () => 0;
  const offsets = createMemo(
    () => ({
      local: pages()[`${pageKey()}:local`] ?? 0,
      server: pages()[`${pageKey()}:server`] ?? 0,
    }),
    undefined,
    { equals: (a, b) => a.local === b.local && a.server === b.server },
  );
  const owners = createMemo(
    () =>
      (["local", "server"] as const).flatMap((source) => {
        const session = source === "local" ? library.localSession() : library.serverSession();
        return session && library.parental.available(source) ? [{ source, session }] : [];
      }),
    undefined,
    {
      equals: (a, b) =>
        a.length === b.length &&
        a.every((row, n) => row.source === b[n]?.source && row.session === b[n]?.session),
    },
  );
  const admitted = createMemo(() =>
    owners().filter((row) => source() === "all" || row.source === source()),
  );
  const viewWindow = createMemo(() => ({
    query: query(),
    kind: musicKind(),
    offset: offset(),
    offsets: offsets(),
    limit: kind() === "all" ? 8 : 50,
    owners: admitted(),
    policy: library.parental.viewScope(),
  }));
  const scope = createMemo(() => ({
    ...viewWindow(),
    window: viewWindow(),
    generation: library.advancedSearch.scope(),
    revision: library.globalSearch.generation(),
  }));
  const [partial, setPartial] = createSignal<{
    scope: ReturnType<typeof scope>;
    data: GlobalReply;
  }>();
  const read = createDiagnosticRead(
    () => (query() && supported() && music() ? scope() : false),
    async (input, admission) => {
      const key = JSON.stringify([
        input.query,
        input.kind,
        input.offsets,
        input.owners.map((row) => row.source),
        input.generation,
        input.revision,
      ]);
      const cached = library.globalSearch.get(key);
      if (cached) return cached;
      const reply = await searchEngines(
        input,
        (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
        admission.current,
        (data) => {
          if (admission.current()) setPartial({ scope: input, data });
        },
      );
      if (admission.current() && !reply.errors.length) library.globalSearch.set(key, reply);
      return reply;
    },
    { retainWithin: (key) => key.window, retainOnError: true },
  );
  const results = () =>
    read.current() ?? (partial()?.scope === scope() ? partial()?.data : undefined);
  const externalScope = createMemo(() => ({
    query: query(),
    enabled: !rule() && external() && hasWebServices(),
    policy: library.parental.viewScope(),
    country: library.podcastDirectory.country(),
    radioOffset: kind() === "radio" ? providerOffset("radio") : 0,
  }));
  const radios = createDiagnosticRead(
    () =>
      externalScope().enabled &&
      query() &&
      library.parental.radioAllowed() &&
      (kind() === "all" || kind() === "radio")
        ? externalScope()
        : false,
    async (input, admission) => {
      const key = `${input.query}:${input.radioOffset}`;
      const cached = library.globalRadioSearch.get(key);
      if (cached) return cached;
      const value = parseStations(await searchRadio(input.query, "", "", input.radioOffset, true));
      if (admission.current()) library.globalRadioSearch.set(key, value);
      return value;
    },
  );
  const podcasts = createDiagnosticRead(
    () =>
      externalScope().enabled &&
      query() &&
      library.parental.podcastsAllowed() &&
      (kind() === "all" || kind() === "podcasts")
        ? externalScope()
        : false,
    async (input, admission) => {
      const key = `${input.country}:${input.query}`;
      const cached = library.globalPodcastSearch.get(key);
      if (cached) return cached;
      const value = parsePodcastDirectory(await browsePodcastDirectory(input.country, input.query));
      if (admission.current()) library.globalPodcastSearch.set(key, value);
      return value;
    },
  );
  const lists = createDiagnosticRead(
    () =>
      query() && admitted().length && (kind() === "all" || kind() === "m3u")
        ? {
            query: query(),
            owners: admitted(),
            offset: kind() === "m3u" ? providerOffset("m3u") : 0,
            kind: kind(),
          }
        : false,
    (input, admission) =>
      searchQueue(
        { ...input, category: "m3u", albums: [], artists: [] },
        (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
        admission.current,
      ),
  );
  const waitingForLists = () => lists.loading() && !lists.current();
  const waitingForRadios = () => radios.loading() && !radios.current();
  const waitingForPodcasts = () => podcasts.loading() && !podcasts.current();
  const waiting = () =>
    (read.loading() && !results()) ||
    waitingForLists() ||
    waitingForRadios() ||
    waitingForPodcasts();
  const changePage = (source: SourceId, value: number) =>
    setPages((previous) => ({ ...previous, [`${pageKey()}:${source}`]: value }));
  return (
    <section class="page result-page global-search-page">
      <div class="section-heading">
        <h1>{t("Recherche")}</h1>
        <div class="catalog-actions">
          <Show when={query() && music()}>
            <For each={results()?.sources.filter((row) => row.collectionExpressions)}>
              {(row) => (
                <SelectionCollection
                  source={row.source}
                  choices={collectionResultKinds.flatMap((id) => {
                    const expression = row.collectionExpressions?.[id];
                    return expression
                      ? [{ id, expression, label: id === "all" ? t("Tout") : t(labels[id]) }]
                      : [];
                  })}
                  preferredChoice={kind()}
                  disabled={read.loading()}
                  reason={`${t("Créer une collection depuis la recherche")} · ${sourceLabel(row.source)}`}
                />
              )}
            </For>
          </Show>
          <IconButton
            class="icon-button"
            label={t("Actualiser les résultats")}
            title={t("Actualiser les résultats")}
            disabled={read.loading()}
            onClick={() => {
              library.globalSearch.clear();
              library.globalRadioSearch.clear();
              library.globalPodcastSearch.clear();
              void read.refetch();
              void lists.refetch();
              void radios.refetch();
              void podcasts.refetch();
              setTidalRevision((revision) => revision + 1);
            }}
            icon={<Icon name="refresh" />}
          />
        </div>
      </div>
      <div class="global-search-controls">
        <p class="global-search-term">
          {rule()
            ? t("Résultats de la règle de collection")
            : query()
              ? t("Résultats pour « {0} »", query())
              : t("Saisissez une recherche dans le champ en haut de l’App.")}
        </p>
        <Show when={!rule()}>
          <ChoiceChips
            label={t("Type de résultat")}
            choices={searchKinds.map((id) => ({ id, label: t(labels[id]) }))}
            selected={kind() === "all" ? [] : [kind()]}
            onSelect={chooseKind}
          />
        </Show>
        <Show when={kind() !== "radio" && kind() !== "podcasts" && !props.initialSource}>
          <ChoiceChips
            label={t("Bibliothèques Aède")}
            choices={owners().map((row) => ({ id: row.source, label: sourceLabel(row.source) }))}
            selected={source() === "all" ? [] : [source()]}
            onSelect={(value) => setSource((value as SourceId) || "all")}
          />
        </Show>
        <Show when={!rule()}>
          <CheckboxRow
            checked={external()}
            onChange={(event) => setExternal(event.currentTarget.checked)}
            disabled={!hasWebServices()}
          >
            {t("Inclure les radios et podcasts sur Internet")}
          </CheckboxRow>
        </Show>
      </div>
      <Show when={!runtime.loading && !supported()}>
        <p class="notice">
          {t("Mettez à jour puis redémarrez Phémios pour utiliser la recherche globale.")}
        </p>
      </Show>
      <Feedback error persistent message={read.error()} />
      <For each={results()?.errors ?? []}>
        {(message) => <Feedback error persistent message={message} />}
      </For>
      <Show when={props.initialSource}>
        {(origin) => (
          <p class="muted">
            {t("Bibliothèque")} · {sourceLabel(origin())}
          </p>
        )}
      </Show>
      <Show when={query() && music() && results()}>
        <GlobalSearchResults
          reply={results()}
          kind={musicKind()}
          busy={read.loading()}
          onKind={chooseKind}
          onPage={changePage}
          artwork={(category, item) => (
            <Show
              when={category === "artists" || category === "albums" ? item.reference : item.release}
              fallback={<GlobalSearchArtwork kind={category} title={item.title} />}
            >
              {(reference) => (
                <CatalogueArtwork
                  reference={reference()}
                  fallbackRelease={category === "artists" ? (item.release ?? undefined) : undefined}
                  label={item.title}
                  class="global-search-artwork"
                />
              )}
            </Show>
          )}
          actions={(category, item) => (
            <Show when={item.reference && !isMusicSearchKind(category)}>
              <CoverPlay reference={item.reference!} title={item.title} withFavourite />
            </Show>
          )}
        />
      </Show>
      <Show when={(kind() === "all" || kind() === "m3u") && !waitingForLists()}>
        <section class="global-search-group">
          <h2>{t("Listes de lecture M3U")}</h2>
          <Feedback error persistent message={lists.error()} />
          <For each={lists.current()?.errors ?? []}>
            {(error) => <Feedback error persistent message={error} />}
          </For>
          <Show
            when={
              !lists.loading() &&
              lists.current() &&
              !lists.current()!.errors.length &&
              !lists.current()!.items.length
            }
          >
            <EmptyState icon="search">{t("Aucun résultat.")}</EmptyState>
          </Show>
          <For each={(lists.current()?.items ?? []).slice(0, kind() === "all" ? 8 : undefined)}>
            {(item) => (
              <SearchPlaylistRow
                title={item.title}
                detail={`${item.detail} · ${sourceLabel(item.source)}`}
                artwork={queueSearchArtwork(item)}
                onPlay={() => {
                  const session = owners().find((row) => row.source === item.source)?.session;
                  if (!session) return;
                  void library.player.readSelection(
                    (current) =>
                      readLibrarySelection(
                        item,
                        session,
                        library.albums(),
                        library.trackSources().find((row) => row.source === item.source)?.scannedAt,
                        () =>
                          current() &&
                          owners().some(
                            (row) => row.session === session && row.source === item.source,
                          ),
                      ),
                    item.source,
                  );
                }}
              />
            )}
          </For>
          <Show
            when={
              kind() === "m3u" &&
              !lists.loading() &&
              (!!lists.current()?.more || providerOffset("m3u") > 0)
            }
          >
            <div class="page-controls">
              <button
                disabled={!providerOffset("m3u") || lists.loading()}
                onClick={() => setProviderOffset("m3u", Math.max(0, providerOffset("m3u") - 50))}
              >
                {t("Précédent")}
              </button>
              <span>{t("Page {0}", providerOffset("m3u") / 50 + 1)}</span>
              <button
                disabled={!lists.current()?.more || lists.loading()}
                onClick={() => setProviderOffset("m3u", providerOffset("m3u") + 50)}
              >
                {t("Suivant")}
              </button>
            </div>
          </Show>
          <Show
            when={
              kind() === "all" &&
              ((lists.current()?.items.length ?? 0) > 8 || lists.current()?.more)
            }
          >
            <button class="global-search-more" onClick={() => chooseKind("m3u")}>
              {t("Voir les listes de lecture")}
            </button>
          </Show>
        </section>
      </Show>
      <Show when={external() && (kind() === "all" || kind() === "radio") && !waitingForRadios()}>
        <section class="global-search-group">
          <h2>{t("Radios")}</h2>
          <Feedback error persistent message={radios.error()} />
          <Show
            when={
              radios.current() &&
              !radios.loading() &&
              !radios.error() &&
              !radios.current()?.stations.length
            }
          >
            <EmptyState icon="radio">{t("Aucune station pour ces critères.")}</EmptyState>
          </Show>
          <RadioStationGallery
            onInspect={(station) => {
              radioBrowseSession.inspect(station);
              window.location.hash = "/radio";
            }}
            stations={(radios.current()?.stations ?? []).slice(0, kind() === "all" ? 8 : undefined)}
            loadLogo={loadRadioLogo}
            onPlay={(station) => library.radio.start(station)}
          />
          <Show
            when={
              kind() === "all" &&
              ((radios.current()?.stations.length ?? 0) > 8 || radios.current()?.more)
            }
          >
            <button class="global-search-more" onClick={() => chooseKind("radio")}>
              {t("Voir tous les résultats")}
            </button>
          </Show>
          <Show
            when={
              kind() === "radio" &&
              !radios.loading() &&
              (!!radios.current()?.stations.length || providerOffset("radio") > 0)
            }
          >
            <div class="page-controls">
              <button
                disabled={!providerOffset("radio") || radios.loading()}
                onClick={() =>
                  setProviderOffset("radio", Math.max(0, providerOffset("radio") - 50))
                }
              >
                {t("Précédent")}
              </button>
              <span>{t("Page {0}", providerOffset("radio") / 50 + 1)}</span>
              <button
                disabled={!radios.current()?.more || radios.loading()}
                onClick={() => setProviderOffset("radio", providerOffset("radio") + 50)}
              >
                {t("Suivant")}
              </button>
            </div>
          </Show>
        </section>
      </Show>
      <Show
        when={external() && (kind() === "all" || kind() === "podcasts") && !waitingForPodcasts()}
      >
        <section class="global-search-group">
          <h2>{t("Podcasts")}</h2>
          <Feedback error persistent message={podcasts.error()} />
          <PodcastGallery
            items={(podcasts.current()?.items ?? []).slice(0, kind() === "all" ? 8 : undefined)}
            sourceLinks
            onSelect={(url) => props.onNavigate(`#/podcasts?show=${encodeURIComponent(url)}`)}
          />
          <Show when={kind() === "all" && (podcasts.current()?.items.length ?? 0) > 8}>
            <button class="global-search-more" onClick={() => chooseKind("podcasts")}>
              {t("Voir tous les résultats")}
            </button>
          </Show>
        </section>
      </Show>
      <Show when={props.tidal} keyed>
        {(service) => (
          <Show when={tidalQuery()} keyed>
            {(text) => (
              <TidalAlbums
                request={{ kind: "search", query: text }}
                service={service}
                revision={tidalRevision()}
                onNavigate={props.onNavigate}
              />
            )}
          </Show>
        )}
      </Show>
      <Show when={waiting()}>
        <PageLoader result />
      </Show>
      <Show when={!admitted().length}>
        <p class="notice">
          {t("Connectez une bibliothèque Aède pour rechercher dans votre musique.")}
        </p>
      </Show>
    </section>
  );
}
