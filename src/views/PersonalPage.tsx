import { CollectionCardView } from "../components/CollectionCardView";
import { Artwork } from "../components/Artwork";
import { CatalogActions } from "../components/CatalogActions";
import { HistoryTrackRow } from "../components/HistoryTrackRow";
import { useViewSession } from "../navigation/ViewSession";
import { QueueAppend } from "../components/QueueAppend";
import { CollectionEditor } from "../components/CollectionEditor";
import { CollectionFreezeToggle } from "../components/CollectionFreezeToggle";
import { CollectionMode } from "../components/CollectionMode";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createManualCollection, readCollectionSummary } from "../library/collection-content";
import { readCollectionPlayback } from "../library/collection-playback";
import { Pagination } from "../components/Pagination";
import { ActivityGlyph } from "../components/ActivityGlyph";
import { PageLoader } from "../components/PageLoader";
import { CoverPlay } from "../components/CoverPlay";
import { historyTrackAction } from "../library/history-actions";
import { currentHistoryListen } from "../library/history-current";
import { AccountNotice } from "../components/AccountNotice";
import { collectionDuration } from "../library/detail-format";
import { StickyHeader } from "../components/StickyHeader";
import { Feedback } from "../components/Feedback";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { Icon } from "../components/Icon";
import { RenameCollection } from "../components/RenameCollection";
import { DeleteCollection } from "../components/DeleteCollection";
import { EmptyState } from "../components/EmptyState";
import { locale } from "../i18n";
import { t } from "../i18n";
import { createSignal, createEffect, on, For, Show } from "solid-js";
import { HistoryReset } from "../components/HistoryReset";
import { CollectionAlbums } from "../components/CollectionAlbums";
import { useLibrary } from "../library/context";
import { normalizeName } from "../library/filtering";
import { JobControls } from "../components/JobControls";
import { M3UExport, downloadM3U, type M3UFile } from "../components/M3UExport";
import { requestAede } from "../platform/desktop";
import { createPersonalReads } from "../library/personal-reads";
import { createPersonalActions } from "../library/personal-actions";
import { createSavedCollection } from "../library/collection-save";
import { sectionIcon, type Section } from "../navigation/routes";
interface Collection {
  release_refs?: string[];
  album_count?: number;
  track_count?: number;
  kind?: "smart" | "manual";
  revision?: string;
  member_count?: number;
  can_restore_rule?: boolean;
  id?: string;
  name: string;
  expression: string;
  duration_ms?: number;
}
interface Playlist {
  id: string;
  name: string;
  track_count: number;
  duplicates?: number;
}
/** Existing owner-scoped services, with explicit save and download actions. */
export function PersonalPage(props: {
  section: Section;
  query: string;
  catalogCompact: boolean;
  initialCollection?: string | undefined;
  initialSource?: "local" | "server" | undefined;
}) {
  const library = useLibrary(),
    [editingCollection, setEditingCollection] = createSignal(false),
    [name, setName] = createSignal(""),
    [collectionsReverse, setCollectionsReverse] = useViewSession().control("collectionsReverse"),
    [collectionsCompact, setCollectionsCompact] = useViewSession().control("collectionsCompact"),
    [expression, setExpression] = createSignal(""),
    [collectionKind, setCollectionKind] = createSignal("smart"),
    [freezeAtCreation, setFreezeAtCreation] = createSignal(false),
    [editedCollection, setEditedCollection] = createSignal(""),
    [selected, setSelected] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [saving, setSaving] = createSignal(false),
    [playingCollection, setPlayingCollection] = createSignal(""),
    [openedCollection, setOpenedCollection] = createSignal(""),
    [offset, setOffset] = createSignal(0);
  let nameInput: HTMLInputElement | undefined;
  const actions = createPersonalActions(
    () => props.section,
    library.session,
    library.source,
    () => {
      setOffset(0);
      setSelected("");
      setMessage("");
      setEditingCollection(false);
      setCollectionKind("smart");
      setFreezeAtCreation(false);
      setEditedCollection("");
      setName("");
      setExpression("");
      setOpenedCollection("");
      setSaving(false);
      setPlayingCollection("");
    },
  );
  createEffect(
    on(
      () => [props.initialSource, props.section] as const,
      ([source, section]) => {
        if (source && section === "collections") library.chooseSource(source);
      },
    ),
  );
  const reads = createPersonalReads(
    () => props.section,
    library.session,
    offset,
    (path, query, owner) => requestAede(path, query, "GET", null, library.source(), owner),
  );
  const page = () => reads.page()?.data;
  const target = createDiagnosticRead(
    () => {
      const owner = library.session(),
        source = library.source();
      return props.section === "collections" &&
        props.initialCollection &&
        owner &&
        (!props.initialSource || props.initialSource === source)
        ? { id: props.initialCollection, source, owner }
        : false;
    },
    (scope, admission) =>
      readCollectionSummary(scope.id, scope.source, scope.owner, admission.current),
  );
  createEffect(
    on(target.current, (row) => {
      if (row) setOpenedCollection(row.name);
    }),
  );
  const history = reads.history;
  const listening = () =>
    currentHistoryListen({
      item: library.player.current(),
      owner: library.sessionFor(library.player.current()?.reference ?? ""),
      session: library.session(),
      status: library.player.state().status,
      offset: offset(),
    });
  const refetch = reads.refetch;
  const album = () => library.albums().find((item) => item.reference === selected());
  const matches = (value: string) => normalizeName(value).includes(normalizeName(props.query));
  const collections = () => {
    const rows = ((page()?.items as Collection[] | undefined) ?? []).filter((row) =>
      matches(`${row.name} ${row.expression}`),
    );
    return collectionsReverse() ? rows.reverse() : rows;
  };
  async function save() {
    const session = library.session(),
      source = library.source();
    if (!session || session.account.role === "auditor" || saving()) return;
    const isCurrent = actions.capture();
    setSaving(true);
    setMessage("");
    try {
      if (collectionKind() === "manual")
        await createManualCollection(name(), source, session, isCurrent);
      else await createSavedCollection(name(), expression(), isCurrent, source, freezeAtCreation());
      if (!isCurrent()) return;
      setMessage(t("Collection enregistrée dans votre compte."));
      setCollectionKind("smart");
      setFreezeAtCreation(false);
      setEditedCollection("");
      setName("");
      setExpression("");
      setEditingCollection(false);
      void refetch();
    } catch (failure) {
      if (isCurrent())
        setMessage(failure instanceof Error ? failure.message : t("Enregistrement impossible."));
    } finally {
      if (isCurrent()) setSaving(false);
    }
  }
  async function playCollection(name: string) {
    const session = library.session(),
      source = library.source(),
      admitted = actions.capture();
    if (
      !session ||
      session.account.role === "auditor" ||
      library.player.busy() ||
      playingCollection()
    )
      return;
    const epoch = library.trackSources().find((row) => row.source === source)?.scannedAt;
    setPlayingCollection(name);
    setMessage("");
    try {
      await library.player.readSelection(
        (current) =>
          readCollectionPlayback(
            name,
            source,
            session,
            library.albums(),
            epoch,
            () => admitted() && current(),
          ),
        source,
      );
    } catch (failure) {
      if (admitted())
        setMessage(failure instanceof Error ? failure.message : t("Lecture indisponible."));
    } finally {
      if (admitted()) setPlayingCollection("");
    }
  }
  async function download(id: string) {
    const isCurrent = actions.capture(),
      source = library.source();
    if (!isCurrent()) return;
    setMessage("");
    try {
      const file = await requestAede<M3UFile>(
        `/api/me/v1/m3u/${encodeURIComponent(id)}`,
        {},
        "GET",
        undefined,
        source,
      );
      if (!isCurrent()) return;
      const path = await downloadM3U(file);
      if (isCurrent()) setMessage(t("M3U téléchargé : {0}", path));
    } catch (failure) {
      if (isCurrent())
        setMessage(failure instanceof Error ? failure.message : t("Téléchargement impossible."));
    }
  }
  return (
    <section
      class="page result-page personal-page"
      classList={{ "history-page": props.section === "history" }}
    >
      <Show when={props.section === "collections"}>
        <StickyHeader visible={!!library.session() && !openedCollection()}>
          <div class="personal-selection-actions">
            <CatalogActions
              reverse={collectionsReverse()}
              compact={collectionsCompact()}
              onReverse={() => setCollectionsReverse(!collectionsReverse())}
              onCompact={() => setCollectionsCompact(true)}
              onGrid={() => setCollectionsCompact(false)}
            />
            <button
              class="icon-button collection-create"
              title={t("Créer une collection")}
              aria-label={t("Créer une collection")}
              aria-expanded={editingCollection()}
              aria-controls="collection-editor"
              disabled={!library.session() || library.session()?.account.role === "auditor"}
              onClick={() => {
                if (saving()) return;
                const open = !editingCollection();
                setEditingCollection(open);
                if (open) queueMicrotask(() => nameInput?.focus());
              }}
            >
              <Icon name="library" />
            </button>
          </div>
        </StickyHeader>
        <AccountNotice connected={!!library.session()} />
        <Show when={editingCollection()}>
          <form
            id="collection-editor"
            class="collection-form"
            method="post"
            aria-label={t("Créer une collection")}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label>
              {t("Nom de la collection")}{" "}
              <input
                ref={(element) => {
                  nameInput = element;
                }}
                required
                value={name()}
                onInput={(event) => setName(event.currentTarget.value)}
              />
            </label>
            <label>
              {t("Mode de la collection")}{" "}
              <ChoiceSelect
                value={collectionKind()}
                options={[
                  { value: "smart", label: t("Intelligente — suit une règle") },
                  { value: "manual", label: t("Manuelle — contenu choisi") },
                ]}
                onChange={setCollectionKind}
              />
            </label>
            <Show
              when={collectionKind() === "smart"}
              fallback={
                <p>{t("Créez une collection vide, puis ajoutez ses albums ou ses pistes.")}</p>
              }
            >
              <label>
                {t("Règle Aède")}{" "}
                <input
                  required
                  value={expression()}
                  placeholder="genre:Jazz"
                  onInput={(event) => setExpression(event.currentTarget.value)}
                />
              </label>{" "}
            </Show>
            <Show when={collectionKind() === "smart"}>
              <small>{t("La règle est validée et enregistrée par le moteur Aède.")}</small>
              <CollectionFreezeToggle
                checked={freezeAtCreation()}
                disabled={saving()}
                onChange={setFreezeAtCreation}
              />
            </Show>
            <div class="annotation-edit-actions">
              <button
                type="submit"
                class="primary"
                disabled={
                  !library.session() || library.session()?.account.role === "auditor" || saving()
                }
              >
                {t("Enregistrer la collection")}{" "}
              </button>
              <button
                type="button"
                class="quiet"
                disabled={saving()}
                onClick={() => setEditingCollection(false)}
              >
                {t("Annuler")}
              </button>
            </div>
          </form>
        </Show>
        <Show
          when={collections().some(
            (row) => !row.kind || !row.revision || row.release_refs === undefined,
          )}
        >
          <Feedback
            persistent
            message={t(
              "Le moteur Aède actif doit être mis à jour puis redémarré pour gérer le contenu et les règles des collections.",
            )}
          />
        </Show>
        <Show when={!openedCollection()}>
          <div
            class="collection-cards"
            classList={{ "collection-cards-list": collectionsCompact() }}
          >
            <For each={collections()}>
              {(row) => (
                <CollectionCardView
                  name={row.name}
                  covers={
                    Array.isArray(row.release_refs)
                      ? row.release_refs
                          .filter((ref) => typeof ref === "string" && ref.startsWith("release:"))
                          .slice(0, 4)
                      : []
                  }
                  onOpen={() => {
                    setEditingCollection(false);
                    setOpenedCollection(row.name);
                  }}
                  renderCover={(reference) => {
                    const album = library.albums().find((a) => a.reference === reference);
                    return (
                      <Show when={album} fallback={<Icon name="disc" />}>
                        {(album) => <Artwork album={album()} thumbnail />}
                      </Show>
                    );
                  }}
                  title={
                    <RenameCollection
                      id={row.id}
                      name={row.name}
                      onEdit={
                        row.kind && row.revision
                          ? () => setEditedCollection(row.id ?? "")
                          : undefined
                      }
                      actions={
                        <>
                          <DeleteCollection
                            id={row.id}
                            name={row.name}
                            onDeleted={() => {
                              if (openedCollection() === row.name) setOpenedCollection("");
                              void refetch();
                            }}
                          />
                          <QueueAppend
                            reference={`track:@phemios/${library.source()}/queue`}
                            title={row.name}
                            disabled={
                              !!playingCollection() ||
                              (row.kind === "manual" && row.member_count === 0)
                            }
                            load={(current) => {
                              const session = library.session(),
                                source = library.source(),
                                admitted = actions.capture();
                              if (!session) throw new Error(t("Lecture indisponible."));
                              return readCollectionPlayback(
                                row.name,
                                source,
                                session,
                                library.albums(),
                                library.trackSources().find((entry) => entry.source === source)
                                  ?.scannedAt,
                                () => admitted() && current(),
                              );
                            }}
                          />
                          <button
                            type="button"
                            class="icon-button quiet"
                            aria-label={t("Lire {0}", row.name)}
                            title={t("Lire {0}", row.name)}
                            aria-busy={playingCollection() === row.name || undefined}
                            disabled={
                              (row.kind === "manual" && row.member_count === 0) ||
                              !library.player.canStart(
                                `track:@phemios/${library.source()}/queue`,
                              ) ||
                              library.player.busy() ||
                              !!playingCollection()
                            }
                            onClick={() => void playCollection(row.name)}
                          >
                            <Show
                              when={playingCollection() === row.name}
                              fallback={<Icon name="play" />}
                            >
                              <ActivityGlyph />
                            </Show>
                          </button>
                        </>
                      }
                      mode={
                        <CollectionMode
                          row={row}
                          editing={false}
                          onChanged={() => void refetch()}
                        />
                      }
                      onRenamed={(name) => {
                        if (openedCollection() === row.name) setOpenedCollection(name);
                        void refetch();
                      }}
                    >
                      <span class="collection-duration" title={t("Durée totale")}>
                        {typeof row.album_count === "number" &&
                        Number.isSafeInteger(row.album_count) &&
                        row.album_count >= 0
                          ? `${row.album_count} ${t(row.album_count === 1 ? "album" : "albums")} · `
                          : ""}
                        {typeof row.track_count === "number" &&
                        Number.isSafeInteger(row.track_count) &&
                        row.track_count >= 0
                          ? `${row.track_count} ${t(row.track_count === 1 ? "piste" : "pistes")} · `
                          : ""}
                        {collectionDuration(row.duration_ms)}
                      </span>
                    </RenameCollection>
                  }
                ></CollectionCardView>
              )}
            </For>
          </div>
        </Show>
      </Show>
      <Show when={editedCollection()}>
        {(id) => (
          <CollectionEditor
            modal
            id={id()}
            onClose={(updated) => {
              const previous = collections().find((row) => row.id === id())?.name;
              if (updated && openedCollection() === previous) setOpenedCollection(updated.name);
              setEditedCollection("");
              void refetch();
            }}
          />
        )}
      </Show>
      <Feedback error persistent message={target.error()} />
      <Show when={props.section === "collections" && openedCollection()}>
        <CollectionAlbums
          name={openedCollection()}
          compact={props.catalogCompact}
          onBack={() => setOpenedCollection("")}
        />
      </Show>
      <Show when={props.section === "analysis" || props.section === "playlists"}>
        <label class="album-selection">
          {t("Album")}{" "}
          <ChoiceSelect
            label={t("Choisissez un album")}
            value={selected()}
            onChange={setSelected}
            options={[
              { value: "", label: t("Choisissez un album") },
              ...library.albums().map((album) => ({
                value: album.reference,
                label:
                  album.title +
                  " · " +
                  (library.artists().find((artist) => artist.reference === album.artist)?.name ??
                    t("Artistes divers")),
              })),
            ]}
          />
        </label>
        <Show when={album()}>
          {(value) => (
            <Show
              when={props.section === "analysis"}
              fallback={<M3UExport release={value().reference} title={value().title} />}
            >
              <JobControls release={value().reference} />
            </Show>
          )}
        </Show>
      </Show>
      <Show when={props.section === "playlists"}>
        <p class="muted">
          {t(
            "Listes déjà enregistrées sur Aède : téléchargez-les pour un autre lecteur. Les réenregistrements identiques sont regroupés.",
          )}
        </p>
        <ul class="personal-list">
          <For each={(page()?.items as Playlist[] | undefined)?.filter((row) => matches(row.name))}>
            {(row) => (
              <li>
                <strong>{row.name}</strong>
                <small>
                  {row.track_count} {t("pistes")}
                  <Show when={(row.duplicates ?? 1) > 1}>
                    {" "}
                    · {t("{0} enregistrements identiques", row.duplicates)}
                  </Show>
                </small>
                <button onClick={() => download(row.id)}>{t("Télécharger le M3U")}</button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.section === "history"}>
        <StickyHeader
          visible={!!library.session()}
          separator={(page()?.total ?? 0) > 0 || !!listening()}
        >
          <div class="personal-selection-actions history-selection-actions">
            <Show when={(page()?.total ?? 0) > 0}>
              <div class="history-reset">
                <HistoryReset
                  onReset={() => {
                    setOffset(0);
                    void refetch();
                  }}
                />
              </div>
            </Show>
          </div>
        </StickyHeader>
        <div class="history-results">
          <AccountNotice connected={!!library.session()} />
          <Show when={listening()}>
            {(row) => (
              <div class="history-current">
                <Icon name={library.player.state().status === "playing" ? "volume" : "pause"} />
                <div>
                  <small>{t("Écoute en cours")}</small>
                  <button
                    class="history-title"
                    disabled={library.player.busy() || !library.player.canStart(row().reference)}
                    onClick={() => {
                      if (library.player.state().status === "paused")
                        void library.player.action("resume");
                    }}
                  >
                    {row().title}
                  </button>
                  <small>
                    {row().artist} · {row().album?.title}
                  </small>
                </div>
              </div>
            )}
          </Show>
          <ul class="personal-list">
            <For
              each={history()?.filter((row) =>
                matches(`${row.title} ${new Date(row.at * 1000).toLocaleString(locale())}`),
              )}
            >
              {(row) => (
                <HistoryTrackRow
                  row={row}
                  disabled={
                    historyTrackAction(row).disabled ||
                    library.player.busy() ||
                    !library.player.canStart(row.track)
                  }
                  onPlay={() =>
                    void library.player.startReference(
                      row.track,
                      historyTrackAction(row).positionMs,
                    )
                  }
                  actions={
                    <CoverPlay
                      reference={historyTrackAction(row).reference}
                      title={row.title}
                      disabled={historyTrackAction(row).disabled}
                      class="history-play"
                      onPlay={() =>
                        library.player.startReference(row.track, historyTrackAction(row).positionMs)
                      }
                      append
                    />
                  }
                />
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={reads.loading() && !reads.page()}>
        <PageLoader />
      </Show>
      <Feedback error persistent message={reads.page()?.error ?? ""} />
      <Show
        when={
          (!library.session() && ["collections", "history"].includes(props.section)) ||
          (page() && !page()?.items.length && (props.section !== "history" || !listening()))
        }
      >
        <EmptyState icon={sectionIcon(props.section)}>
          {t("Aucun élément enregistré dans cette rubrique.")}
        </EmptyState>
      </Show>
      <Show when={(page()?.total ?? 0) > 50}>
        <Pagination
          offset={offset()}
          size={50}
          total={page()?.total ?? 0}
          count={page()?.items.length ?? 0}
          busy={reads.loading()}
          onOffset={setOffset}
        />
      </Show>
      <Feedback message={message()} />
    </section>
  );
}
