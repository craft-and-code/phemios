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
  type JSX,
} from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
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
    [message, setMessage] = createSignal(""),
    [failed, setFailed] = createSignal(false),
    [busy, setBusy] = createSignal(false);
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
  const downloadIdentity = createMemo(() => ({ scope: scope(), file: reads.selected() }));
  createEffect(on(downloadIdentity, () => setMessage(""), { defer: true }));
  async function download(row: M3URow) {
    const held = scope();
    if (!held || busy()) return false;
    const current = reads.captureRow(held, row);
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const file = reads.detail()?.id === row.id ? reads.detail() : await reads.readFile(held, row);
      if (!file || !current()) return false;
      const path = await downloadM3U(file);
      if (!disposed && current()) {
        setMessage(t("M3U téléchargé : {0}", path));
        return true;
      }
      return false;
    } catch (failure) {
      if (!disposed && current()) {
        setFailed(true);
        setMessage(String(failure));
      }
      return false;
    } finally {
      if (!disposed) setBusy(false);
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
    if (!held || !reads.captureRow(held, row)() || busy()) return;
    const current = reads.captureRow(held, row);
    setMessage("");
    setFailed(false);
    try {
      await library.player.readSelection((admitted) => selection(row, admitted), held.source);
    } catch (failure) {
      if (current()) {
        setFailed(true);
        setMessage(String(failure));
      }
    }
  }
  const queueReference = () => `track:@phemios/${scope()?.source}/queue`;
  const covers = (row: M3URow) =>
    row.artwork?.albums.map((reference) => library.image(reference, "cover"));
  const actions = (row: M3URow) => (
    <>
      <QueueAppend
        reference={queueReference()}
        title={row.name}
        disabled={busy()}
        load={(current) => selection(row, current)}
      />
      <DownloadButton
        identity={{ scope: scope(), id: row.id }}
        label={t("Télécharger le M3U")}
        disabled={busy()}
        onClick={() => download(row)}
      />
      <CoverPlayView
        reference={row.id}
        title={row.name}
        variant="row"
        label={t("Lire la liste {0}", row.name)}
        disabled={
          busy() ||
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
      <Feedback message={message()} error={failed()} onClose={() => setMessage("")} />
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
