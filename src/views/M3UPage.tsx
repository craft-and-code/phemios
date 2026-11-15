import { SearchInput } from "../components/SearchField";
import { M3UToolbar } from "../components/M3UToolbar";
import { M3UGallery } from "../components/M3UGallery";
import { M3UPreview } from "../components/M3UPreview";
import { QueueAppend } from "../components/QueueAppend";
import { CoverPlayView } from "../components/CoverPlayView";
import { sourceLabel } from "../library/sources";
import { readLibrarySelection } from "../library/selection-read";
import { useViewSession } from "../navigation/ViewSession";
import { Pagination } from "../components/Pagination";
import { RefreshButton } from "../components/RefreshButton";
import { StickyHeader } from "../components/StickyHeader";
import { DownloadButton } from "../components/DownloadButton";
import { AccountNotice } from "../components/AccountNotice";
import {
  batch,
  createMemo,
  createSignal,
  createEffect,
  on,
  onCleanup,
  Show,
  untrack,
  type JSX,
} from "solid-js";
import { useLibrary } from "../library/context";
import { isNative, requestAede } from "../platform/desktop";
import { createExportState } from "../library/export-state";
import { createM3UBrowser, createM3UFilter } from "../library/m3u-browser";
import { m3uInventoryMessage, type M3UKind, type M3URow } from "../library/m3u-files";
import { downloadM3U } from "../components/M3UExport";
import { PageLoader } from "../components/PageLoader";
import { Feedback } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { t } from "../i18n";
/** Existing folder files and owner-private exports stay distinct, with inert previews and exact downloads. */
export function M3UPage(props: { query: string; navigation?: JSX.Element }) {
  const library = useLibrary(),
    [kind, setKind] = useViewSession().control("m3uKind"),
    [playError, setPlayError] = createSignal("");
  const ownership = createMemo(() => ({ session: library.session(), source: library.source() }));
  const { offset, query, draft, setOffset, setQuery, setDraft } = createM3UFilter(
    ownership,
    props.query.trim(),
  );
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  createEffect(
    on(
      () => props.query,
      (value) => {
        const held = ownership();
        const timer = setTimeout(() => {
          if (held !== ownership()) return;
          batch(() => {
            setOffset(0);
            setQuery(value.trim());
            setDraft(value.trim());
          });
        }, 250);
        onCleanup(() => clearTimeout(timer));
      },
      { defer: true },
    ),
  );
  const scope = createMemo(() => {
    const session = library.session();
    return session
      ? { session, source: library.source(), kind: kind(), offset: offset(), query: query() }
      : undefined;
  });
  const reads = createM3UBrowser(scope, (path, query, source, owner) =>
    requestAede(path, query, "GET", null, source, owner),
  );
  createEffect(() => {
    const recovered = reads.recoveryOffset();
    if (recovered !== undefined) setOffset(recovered);
  });
  const downloads = createExportState(reads.actions);
  createEffect(on(reads.actions, () => setPlayError(""), { defer: true }));
  async function download(row: M3URow) {
    const held = scope();
    if (!held || !reads.captureRow(held, row)()) return false;
    const action = downloads.begin();
    if (!action) return false;
    try {
      const file = await reads.fileForDownload(held, row, isNative());
      if (!file || !action.current()) return false;
      const path = await downloadM3U(file, held.session);
      if (!action.current()) return false;
      action.feedback(t("M3U téléchargé : {0}", path));
      return true;
    } catch (failure) {
      action.feedback(String(failure), true);
      return false;
    } finally {
      action.finish();
    }
  }
  function selection(row: M3URow, admitted: () => boolean) {
    const held = scope();
    if (!held) return Promise.resolve(undefined);
    const current = reads.captureRow(held, row);
    return readLibrarySelection(
      {
        key: `${held.source}:${row.id}`,
        source: held.source,
        title: row.name,
        detail: "",
        playlist: { id: row.id, kind: held.kind },
      },
      held.session,
      library.albums(),
      library.trackSources().find((value) => value.source === held.source)?.scannedAt,
      () => !disposed && current() && admitted(),
    );
  }
  async function play(row: M3URow) {
    const held = scope();
    if (!held) return;
    const current = reads.captureRow(held, row);
    if (!current()) return;
    setPlayError("");
    try {
      await library.player.readSelection((admitted) => selection(row, admitted), held.source);
    } catch (failure) {
      if (current()) setPlayError(String(failure));
    }
  }
  const queueReference = () => `track:@phemios/${scope()?.source}/queue`;
  const covers = (row: M3URow) =>
    row.artwork?.albums.map((reference) => library.image(reference, "cover"));
  function observeArtwork(row: M3URow | undefined) {
    const albums = row?.artwork?.albums;
    const held = scope();
    if (!albums || !held || !library.publicSnapshot(held.source)) return;
    const releases = untrack(() =>
      albums.map((reference) => library.prioritizeVisibleArtwork(reference, ["cover"])),
    );
    return () => releases.forEach((release) => release());
  }
  const actions = (row: M3URow) => (
    <>
      <QueueAppend
        reference={queueReference()}
        title={row.name}
        load={(current) => selection(row, current)}
      />
      <DownloadButton
        identity={reads.actions()}
        label={t("Télécharger le M3U")}
        disabled={downloads.busy()}
        onClick={() => download(row)}
      />
      <CoverPlayView
        reference={row.id}
        title={row.name}
        variant="row"
        label={t("Lire la liste {0}", row.name)}
        disabled={
          library.player.busy() ||
          row.track_count === 0 ||
          !library.player.canStart(queueReference())
        }
        onPlay={() => play(row)}
      />
    </>
  );
  function choose(next: M3UKind) {
    batch(() => {
      setOffset(0);
      setKind(next);
    });
  }
  return (
    <section class="page result-page m3u-page">
      <StickyHeader visible={!!library.session()}>
        <M3UToolbar
          navigation={
            <Show when={reads.selected()} fallback={props.navigation}>
              <button type="button" class="text-action m3u-back" onClick={reads.clearSelection}>
                <Icon name="chevron-left" />
                {t("Listes de lecture M3U")}
              </button>
            </Show>
          }
          kind={kind()}
          onChoose={choose}
          total={reads.page()?.total}
          refresh={
            <RefreshButton
              identity={library.session()}
              label={t("Actualiser les listes M3U")}
              busy={reads.refreshing() || reads.detailLoading()}
              disabled={
                !library.session() ||
                (reads.pending() && !reads.refreshing() && !reads.detailLoading())
              }
              onCancel={reads.cancel}
              onRefresh={() => {
                void reads.refetch();
                if (reads.selected()) void reads.retryDetail();
              }}
            />
          }
        />
      </StickyHeader>
      <AccountNotice />
      <Feedback error message={reads.error()} />
      <Feedback
        error
        persistent
        class="m3u-inventory-notice"
        message={m3uInventoryMessage(reads.page())}
      />
      <Show when={reads.artworkSupported() === false}>
        <Feedback
          persistent
          message={t(
            "Les pochettes M3U nécessitent un moteur Aède plus récent. Mettez à jour puis redémarrez votre bibliothèque.",
          )}
        />
      </Show>
      <Show when={!reads.selected()}>
        <form
          class="m3u-filter"
          onSubmit={(event) => {
            event.preventDefault();
            batch(() => {
              setOffset(0);
              setQuery(draft().trim());
            });
          }}
        >
          <SearchInput
            maxlength="120"
            aria-label={t("Rechercher les listes M3U")}
            placeholder={t("Rechercher les listes M3U")}
            value={draft()}
            onInput={(event) => setDraft(event.currentTarget.value)}
          />
          <button type="submit">{t("Rechercher")}</button>
        </form>
      </Show>
      <Feedback message={playError()} error onClose={() => setPlayError("")} />
      <Feedback
        message={downloads.message()}
        error={downloads.failed()}
        onClose={downloads.dismiss}
      />
      <div class="m3u-results">
        <Show
          when={reads.selected()}
          fallback={
            <>
              <Show when={reads.loading()}>
                <PageLoader result />
              </Show>
              <Show
                when={reads.page()?.items.length}
                fallback={
                  <Show when={library.session() && !reads.loading() && !reads.error()}>
                    <EmptyState icon="playlist">
                      {kind() === "files"
                        ? t("Aucun fichier M3U dans cette sélection.")
                        : t("Aucun export M3U enregistré.")}
                    </EmptyState>
                  </Show>
                }
              >
                <M3UGallery
                  rows={reads.page()!.items}
                  source={sourceLabel(library.source())}
                  covers={covers}
                  observeArtwork={observeArtwork}
                  onOpen={(row) => reads.select(row.id)}
                  actions={actions}
                />
              </Show>
            </>
          }
        >
          <Show when={reads.detailLoading()}>
            <PageLoader result />
          </Show>
          <Show when={reads.detailError()}>
            <div class="error-retry">
              <Feedback error persistent message={reads.detailError()} />
              <RefreshButton
                identity={library.session()}
                busy={reads.detailLoading()}
                onRefresh={reads.retryDetail}
              />
            </div>
          </Show>
          <Show when={reads.detail()}>
            {(file) => (
              <M3UPreview
                name={file().name}
                path={file().path}
                titles={file().titles}
                source={sourceLabel(library.source())}
                covers={reads.selectedRow() ? covers(reads.selectedRow()!) : undefined}
                observeArtwork={() => observeArtwork(reads.selectedRow())}
                actions={reads.selectedRow() ? actions(reads.selectedRow()!) : null}
              />
            )}
          </Show>
        </Show>
      </div>
      <Show when={!reads.selected() && (reads.page()?.total ?? 0) > 50}>
        <Pagination
          offset={offset()}
          size={50}
          total={reads.page()?.total ?? 0}
          count={reads.page()?.items.length ?? 0}
          busy={reads.refreshing()}
          onOffset={setOffset}
        />
      </Show>
    </section>
  );
}
