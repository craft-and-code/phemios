import { M3UToolbar } from "../components/M3UToolbar";
import { PlaylistArtwork } from "../components/PlaylistArtwork";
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
  For,
  Show,
  type JSX,
} from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { createM3UBrowser } from "../library/m3u-browser";
import { m3uInventoryMessage, type M3UKind } from "../library/m3u-files";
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
    [offset, setOffset] = createSignal(0),
    [query, setQuery] = createSignal(props.query.trim()),
    [message, setMessage] = createSignal(""),
    [failed, setFailed] = createSignal(false),
    [busy, setBusy] = createSignal(false);
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  createEffect(
    on(
      () => props.query,
      (value) => {
        const timer = setTimeout(() => {
          batch(() => {
            setOffset(0);
            setQuery(value.trim());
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
  const reads = createM3UBrowser(scope, (path, query, source) =>
    requestAede(path, query, "GET", null, source),
  );
  const downloadIdentity = createMemo(() => ({ scope: scope(), file: reads.selected() }));
  createEffect(on(downloadIdentity, () => setMessage(""), { defer: true }));
  async function download() {
    const held = scope(),
      file = reads.detail();
    if (!held || !file || busy()) return false;
    const current = reads.captureFile(held, file.id);
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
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
  async function play() {
    const held = scope(),
      file = reads.detail();
    if (!held || !file || reads.detailLoading() || busy()) return;
    const current = reads.captureFile(held, file.id);
    setMessage("");
    setFailed(false);
    try {
      await library.player.readSelection(
        (admitted) =>
          readLibrarySelection(
            {
              key: `${held.source}:${file.id}`,
              source: held.source,
              title: file.name,
              detail: "",
              playlist: { id: file.id, kind: held.kind },
            },
            held.session,
            library.albums(),
            library.trackSources().find((row) => row.source === held.source)?.scannedAt,
            () => !disposed && current() && admitted(),
          ),
        held.source,
      );
    } catch (failure) {
      if (!disposed && current()) {
        setFailed(true);
        setMessage(failure instanceof Error ? failure.message : String(failure));
      }
    }
  }
  function choose(next: M3UKind) {
    batch(() => {
      setOffset(0);
      setKind(next);
    });
  }
  return (
    <section class="page m3u-page">
      <StickyHeader visible={!!library.session()}>
        <M3UToolbar
          navigation={props.navigation}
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
      <Show when={reads.loading()}>
        <PageLoader />
      </Show>
      <Show
        when={reads.page()?.items.length}
        fallback={
          <Show when={!reads.loading() && !reads.error()}>
            <EmptyState icon="playlist">
              {kind() === "files"
                ? t("Aucun fichier M3U dans cette sélection.")
                : t("Aucun export M3U enregistré.")}
            </EmptyState>
          </Show>
        }
      >
        <div class="m3u-workspace">
          <ul class="m3u-library" tabIndex={0} aria-label={t("Fichiers de la bibliothèque")}>
            <For each={reads.page()?.items}>
              {(row) => (
                <li>
                  <button
                    aria-pressed={reads.selected() === row.id}
                    onClick={() => reads.select(row.id)}
                  >
                    <PlaylistArtwork
                      covers={row.artwork?.albums.map((reference) =>
                        library.image(reference, "cover"),
                      )}
                    />
                    <span class="m3u-row-name">
                      <strong>{row.name}</strong>
                      <Show when={row.path}>
                        <small title={row.path}>{row.path}</small>
                      </Show>
                    </span>
                    <Show when={row.track_count !== null}>
                      <small>{t("{0} pistes", row.track_count)}</small>
                    </Show>
                  </button>
                </li>
              )}
            </For>
          </ul>
          <section class="m3u-preview" aria-busy={reads.detailLoading()}>
            <Show when={reads.detailLoading()}>
              <PageLoader />
            </Show>
            <Show when={reads.detailError()}>
              <div class="error-retry">
                <Feedback error message={reads.detailError()} />
                <RefreshButton
                  identity={library.session()}
                  busy={reads.detailLoading()}
                  disabled={reads.pending() && !reads.detailLoading()}
                  onCancel={reads.cancel}
                  onRefresh={reads.retryDetail}
                />
              </div>
            </Show>
            <Show
              when={reads.detail()}
              fallback={
                <Show when={!reads.selected()}>
                  <EmptyState icon="playlist">{t("Sélectionnez une liste M3U.")}</EmptyState>
                </Show>
              }
            >
              {(file) => (
                <>
                  <div class="section-heading">
                    <h2 title={file().name}>{file().name}</h2>
                    <div class="detail-export-actions">
                      <DownloadButton
                        identity={downloadIdentity()}
                        label={t("Télécharger le M3U")}
                        disabled={reads.detailLoading()}
                        busy={busy()}
                        onClick={download}
                      />
                      <button
                        type="button"
                        class="icon-button quiet"
                        aria-label={t("Lire la liste {0}", file().name)}
                        title={t("Lire la liste {0}", file().name)}
                        disabled={
                          reads.detailLoading() ||
                          busy() ||
                          library.player.busy() ||
                          !file().titles.length ||
                          !library.player.canStart(`track:@phemios/${scope()?.source}/queue`)
                        }
                        onClick={() => void play()}
                      >
                        <Icon name="play" />
                      </button>
                    </div>
                  </div>
                  <Show when={file().path}>
                    <p class="muted m3u-file-path" title={file().path}>
                      {file().path}
                    </p>
                  </Show>
                  <Show when={message()}>
                    <Feedback message={message()} error={failed()} onClose={() => setMessage("")} />
                  </Show>
                  <p class="muted">{t("{0} pistes", file().titles.length)}</p>
                  <Show
                    when={file().titles.length}
                    fallback={
                      <EmptyState icon="playlist">{t("Cette liste M3U est vide.")}</EmptyState>
                    }
                  >
                    <ol tabIndex={0} aria-label={file().name}>
                      <For each={file().titles}>{(title) => <li>{title}</li>}</For>
                    </ol>
                  </Show>
                </>
              )}
            </Show>
          </section>
        </div>
      </Show>
      <Show when={(reads.page()?.total ?? 0) > 50}>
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
