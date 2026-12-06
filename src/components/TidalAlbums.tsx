import { Feedback } from "./Feedback";
import { createEffect, createSignal, createUniqueId, For, on, onCleanup, Show } from "solid-js";
import { tidalAlbumRoute } from "../library/tidal-embed";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import { PageLoader } from "./PageLoader";
import type { TidalTest } from "./TidalConnection";
import tidalLogo from "../assets/streaming/tidal.png";

interface TidalAlbum {
  id: string;
  title: string | null;
  artists: string[];
  cover: string | null;
  url: string | null;
}

export interface TidalPage {
  albums: TidalAlbum[];
  next: string | null;
}

export type TidalRequest =
  { kind: "albums" | "playlists" | "discovery" } | { kind: "search"; query: string };

export const savedTidalAlbums: TidalRequest = { kind: "albums" };
const labels = {
  albums: { title: "Albums enregistrés sur TIDAL", empty: "Aucun album enregistré sur TIDAL." },
  playlists: {
    title: "Listes enregistrées sur TIDAL",
    empty: "Aucune liste enregistrée sur TIDAL.",
  },
  discovery: {
    title: "Mix Découverte TIDAL",
    empty: "Aucune recommandation disponible sur TIDAL.",
  },
  search: { title: "Albums du catalogue TIDAL", empty: "Aucun album trouvé sur TIDAL." },
} as const;

/** Only an actual entitlement response reports flags. An unavailable diagnostic says nothing about playback. */
export type TidalEntitlementsResult =
  | { status: "consentRequired" | "unavailable" }
  | { status: "reported"; music: boolean; dj: boolean };

export interface TidalStatus {
  connected: boolean;
  clientId?: string | null;
  reconnect?: boolean;
}

/** A view-scoped service. The desktop adapter binds each action to the exact native account. */
export interface TidalLibrary {
  connect: TidalTest;
  albums: (cursor?: string) => Promise<TidalPage | null>;
  disconnect: () => Promise<void>;
  status?: () => Promise<TidalStatus>;
  entitlements?: () => Promise<TidalEntitlementsResult | null>;
  rememberedClientId?: () => string | undefined;
  catalogue?: (request: TidalRequest, cursor?: string) => Promise<TidalPage | null>;
  cached?: (request: TidalRequest) => TidalPage | null | undefined;
}

function AlbumCard(props: {
  album: TidalAlbum;
  placeholder: string;
  onNavigate?: ((hash: string) => void) | undefined;
}) {
  const [missing, setMissing] = createSignal(false);
  const title = () => props.album.title ?? t(props.placeholder);
  const albumRoute = () => props.onNavigate && tidalAlbumRoute(props.album.id);
  return (
    <li class="tidal-album">
      <div class="tidal-album-artwork">
        <Show
          when={props.album.cover && !missing() && props.album.cover}
          fallback={<Icon name="disc" />}
        >
          {(cover) => (
            <img
              src={cover()}
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              onError={() => setMissing(true)}
            />
          )}
        </Show>
      </div>
      <Show
        when={albumRoute()}
        fallback={
          <Show when={props.album.url} fallback={<strong>{title()}</strong>}>
            {(url) => (
              <a class="metadata-link" href={url()} target="_blank" rel="noopener noreferrer">
                {title()} <Icon name="external" />
              </a>
            )}
          </Show>
        }
      >
        {(href) => (
          <a
            class="metadata-link"
            href={href()}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              props.onNavigate?.(href());
            }}
          >
            {title()}
          </a>
        )}
      </Show>
      <Show when={props.album.artists.length > 0}>
        <span class="muted">{props.album.artists.join(" · ")}</span>
      </Show>
    </li>
  );
}

/** Keep the confirmed page visible during additional reads and retire late replies on owner changes. */
export function TidalAlbums(props: {
  service: TidalLibrary;
  request?: TidalRequest;
  revision?: number;
  onConnected?: (connected: boolean) => void;
  onReadError?: () => void;
  onNavigate?: ((hash: string) => void) | undefined;
}) {
  const heading = createUniqueId();
  const request = props.request ?? savedTidalAlbums;
  const collection = request.kind === "albums";
  const search = request.kind === "search";
  const saved = props.service.cached?.(request);
  const [albums, setAlbums] = createSignal<TidalAlbum[]>(saved?.albums ?? []);
  const [next, setNext] = createSignal<string | undefined>(saved?.next ?? undefined);
  const [ready, setReady] = createSignal(Boolean(saved));
  const [disconnected, setDisconnected] = createSignal(saved === null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const [checking, setChecking] = createSignal(true);
  const visited = new Set<string>();
  let initial = saved;
  let failedCursor: string | undefined;
  let reload = false;
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(
    on(
      () => props.revision,
      () => {
        setDisconnected(false);
        setChecking(true);
        if (busy()) reload = true;
        else void load();
      },
    ),
  );

  async function load(cursor?: string) {
    if (busy()) return;
    setBusy(true);
    setError(undefined);
    failedCursor = cursor;
    const revision = props.revision;
    try {
      const page = props.service.catalogue
        ? await props.service.catalogue(request, cursor)
        : await props.service.albums(cursor);
      if (!alive || props.revision !== revision) return;
      if (!page) {
        props.onConnected?.(false);
        setReady(false);
        setDisconnected(true);
        setAlbums([]);
        setNext(undefined);
        return;
      }
      if (cursor === undefined) {
        if (page === initial && ready()) {
          props.onConnected?.(true);
          return;
        }
        initial = page;
        visited.clear();
      }
      const future = page.next ?? undefined;
      if (future && (visited.has(future) || future === cursor))
        throw new Error(t("La pagination des albums TIDAL est invalide."));
      if (cursor !== undefined) visited.add(cursor);
      const previous = new Map(albums().map((album) => [album.id, album]));
      const merged = cursor === undefined ? new Map<string, TidalAlbum>() : new Map(previous);
      for (const album of page.albums) {
        if (merged.has(album.id)) continue;
        const old = previous.get(album.id);
        // Keep existing cover elements when revalidation returns the same item.
        const unchanged =
          old &&
          old.title === album.title &&
          old.cover === album.cover &&
          old.url === album.url &&
          old.artists.join("\n") === album.artists.join("\n");
        merged.set(album.id, unchanged ? old : album);
      }
      setAlbums([...merged.values()]);
      setNext(future);
      setReady(true);
      setDisconnected(false);
      props.onConnected?.(true);
    } catch (cause) {
      if (alive && props.revision === revision) {
        setError(
          cause instanceof Error ? cause.message : t("Impossible de charger les albums TIDAL."),
        );
        props.onReadError?.();
      }
    } finally {
      if (alive) {
        setBusy(false);
        setChecking(false);
        if (reload) {
          reload = false;
          void load();
        }
      }
    }
  }

  return (
    <Show
      when={!disconnected() && (ready() || error() || (checking() && !search && saved !== null))}
    >
      <section class="tidal-albums" aria-labelledby={heading}>
        <div class="tidal-albums-header">
          <h2 id={heading}>
            <Show when={search}>
              <img class="tidal-search-logo" src={tidalLogo} alt="" width={753} height={100} />
            </Show>
            {t(labels[request.kind].title)}
          </h2>
        </div>
        <Show when={error()}>
          {(message) => (
            <div class="tidal-albums-notice">
              <Feedback error message={message()} />
              <ActionButton type="button" onClick={() => void load(failedCursor)}>
                {t("Réessayer")}
              </ActionButton>
            </div>
          )}
        </Show>
        <Show when={busy() && albums().length === 0}>
          <PageLoader inline deferred label={t("Chargement du catalogue TIDAL…")} />
        </Show>
        <Show when={ready() && !busy() && !error() && albums().length === 0 && !next()}>
          <p class="muted">{t(labels[request.kind].empty)}</p>
        </Show>
        <Show when={albums().length > 0}>
          <p class="sr-only" role="status">
            {t("{0} résultats TIDAL affichés", albums().length)}
          </p>
          <ul class="tidal-album-grid" role="list" aria-busy={busy()}>
            <For each={albums()}>
              {(album) => (
                <AlbumCard
                  album={album}
                  onNavigate={collection || search ? props.onNavigate : undefined}
                  placeholder={
                    collection || search ? "Album TIDAL indisponible" : "Contenu TIDAL indisponible"
                  }
                />
              )}
            </For>
          </ul>
        </Show>
        <Show when={error() ? undefined : next()}>
          {(cursor) => (
            <div class="tidal-albums-more">
              <ActionButton
                type="button"
                disabled={busy()}
                busy={busy()}
                onClick={() => void load(cursor())}
              >
                {t(collection || search ? "Afficher plus d’albums" : "Afficher plus de résultats")}
              </ActionButton>
            </div>
          )}
        </Show>
      </section>
    </Show>
  );
}
