import { PersonalCoverAnnotation } from "./PersonalCoverAnnotation";
import { ListenLaterButton } from "./ListenLaterButton";
import { createVisibleCardReads } from "../library/visible-card-reads";
import { referenceSource, type SourceId } from "../library/sources";
import { CATALOGUE_PAGE_SIZE } from "../library/catalogue-window";
import { browseCataloguePage } from "../library/catalogue-request";
import { annotateAlbum } from "../library/album-annotation";
import { albumEditionKey, catalogAlbumEditions } from "../library/group-album-editions";
import { createArtistAlbumListening } from "../library/artist-album-listening";
import { Feedback } from "./Feedback";
import {
  For,
  Show,
  createMemo,
  createEffect,
  createSignal,
  onMount,
  onCleanup,
  untrack,
} from "solid-js";
import { useLibrary } from "../library/context";
import { createKeyedRows } from "../library/keyed-rows";
import { catalogIndex } from "../library/index";
import {
  artistDiscography,
  artistAlbumPreviews,
  artistPresentationImage,
  artistPresentationKinds,
  readArtistPreviewAlbums,
  type ArtistAlbumOrder,
} from "../library/artist-presentation";
import type { ArtistView } from "../library/tool-preferences";
import type { Album, Artist } from "../library/types";
import { countryName, locale } from "../i18n";
import { ArtistCard } from "./ArtistCard";
import { CoverPlay } from "./CoverPlay";
import { Artwork } from "./Artwork";
import { SourceBadge } from "./SourceBadge";
import { Icon } from "./Icon";
/** Resident art and owner-scoped annotated albums feed the two presentation surfaces. */
export function ArtistGallery(props: {
  artists: readonly Artist[];
  view: ArtistView;
  albumOrder?: ArtistAlbumOrder;
  separateEditions?: boolean;
}) {
  const library = useLibrary();
  const rows = createKeyedRows(
    () => props.artists,
    (artist) => artist.reference,
  );
  const index = createMemo(() => catalogIndex(library.artists(), library.albums()));
  const sourceScope = (source: SourceId) =>
    createMemo(() => ({
      session: source === "local" ? library.localSession() : library.serverSession(),
      snapshot: library.publicSnapshot(source),
      policy: library.parental.viewScope(),
    }));
  const scopes = { local: sourceScope("local"), server: sourceScope("server") };
  const order = () => props.albumOrder ?? "automatic";
  const seed = Math.floor(Math.random() * 2 ** 32);
  const history = createArtistAlbumListening({
    enabled: () => !library.demo && order() === "least-listened",
    session: (source) => (source === "local" ? library.localSession() : library.serverSession()),
    policy: library.parental.viewScope,
    checkpoint: library.listeningCheckpoint,
  });
  const editionKey = (album: Album) =>
    props.separateEditions ? album.reference : albumEditionKey(album);
  type Preview = { scope: ReturnType<typeof scopes.local>; albums: readonly Album[] };
  const [previews, setPreviews] = createSignal(new Map<string, Preview>());
  const previewScope = (ref: string) => {
    const scope = scopes[referenceSource(ref)]();
    return scope.session && scope.snapshot?.catalogueOnDemand ? scope : undefined;
  };
  const preview = (ref: string) => {
    const row = previews().get(ref);
    return row?.scope === previewScope(ref) ? row : undefined;
  };
  const [recoveryError, setRecoveryError] = createSignal("");
  const previewReads = createVisibleCardReads({
    enabled: () => !library.demo,
    scope: previewScope,
    cached: (ref) => !!preview(ref),
    async load(ref, current) {
      const source = referenceSource(ref);
      const scope = previewScope(ref);
      if (!scope?.session || !scope.snapshot) return;
      const { session, snapshot } = scope;
      const albums = await readArtistPreviewAlbums(
        ref,
        CATALOGUE_PAGE_SIZE,
        (offset, limit) =>
          browseCataloguePage(
            "albums",
            source,
            session,
            snapshot,
            { artist: ref, sort: "name" },
            offset,
            limit,
            scope.policy,
          ),
        current,
      );
      if (albums && current()) setPreviews((rows) => new Map(rows).set(ref, { scope, albums }));
    },
    failed: (failure) => setRecoveryError(String(failure)),
  });
  const recovery = createVisibleCardReads({
    enabled: () => props.view === "discography" && !library.demo,
    scope: (ref) => {
      const scope = scopes[referenceSource(ref)]();
      return scope.session ? scope : undefined;
    },
    cached: (ref) => !!library.image(ref, "logo") || !!library.imageError(ref, "logo"),
    load: (ref) => library.warmImage(ref, "logo"),
    failed: (failure) => setRecoveryError(String(failure)),
  });
  const elements = new Map<Element, (visible: boolean) => void>();
  let observer: IntersectionObserver | undefined;
  onMount(() => {
    if (typeof IntersectionObserver !== "function") {
      for (const setVisible of elements.values()) setVisible(true);
      return;
    }
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) elements.get(entry.target)?.(entry.isIntersecting);
    });
    for (const element of elements.keys()) observer.observe(element);
  });
  createEffect(() => {
    scopes.local();
    scopes.server();
    void props.view;
    setRecoveryError("");
    untrack(() => {
      recovery.refresh();
      previewReads.refresh();
    });
  });
  onCleanup(() => {
    observer?.disconnect();
    recovery.dispose();
    previewReads.dispose();
  });
  return (
    <>
      <Feedback error message={recoveryError()} />
      <Feedback error message={history.error()} />
      <ul
        class={`artist-presentations artist-presentations-${props.view}`}
        data-album-order={order()}
      >
        <For each={rows.keys()}>
          {(reference) => {
            const artist = rows.row(reference);
            const [visible, setVisible] = createSignal(false);
            const portrait = () => artist().media?.portrait === true;
            const background = () => artist().media?.background === true;
            const banner = () => artist().media?.banner === true;
            createEffect(() => {
              if (!visible() || library.demo) return;
              const kinds = artistPresentationKinds(props.view).filter((kind) => {
                if (kind === "portrait") return portrait();
                if (kind === "background") return background();
                return !portrait() && !background() && banner();
              });
              onCleanup(library.prioritizeVisibleArtwork(reference, kinds));
            });
            createEffect(() => {
              const active = visible() && artist().media?.logo === undefined;
              untrack(() => recovery.visibility(reference, active));
            });
            createEffect(() => {
              const active = visible() && artist().principalReleaseCount !== 0;
              untrack(() => previewReads.visibility(reference, active));
            });
            onCleanup(() => {
              recovery.visibility(reference, false);
              previewReads.visibility(reference, false);
              if (previews().has(reference))
                setPreviews((rows) => {
                  const remaining = new Map(rows);
                  remaining.delete(reference);
                  return remaining;
                });
            });
            const loadedPreview = createMemo(() => preview(reference));
            const editions = createMemo(() => {
              const loaded = loadedPreview();
              return loaded
                ? loaded.albums.map((album) =>
                    annotateAlbum(album, library.annotations[album.reference]),
                  )
                : artistDiscography(artist(), index().albumsByArtist.get(reference) ?? []);
            });
            const albums = createMemo(() =>
              catalogAlbumEditions(
                editions(),
                "albums",
                library.annotations,
                props.separateEditions,
              ),
            );
            const visits = createMemo(() => {
              if (order() !== "least-listened") return;
              const counts = new Map<string, number>();
              for (const album of editions()) {
                const count = history.visits(album.reference);
                if (count === undefined) continue;
                const key = editionKey(album);
                counts.set(key, (counts.get(key) ?? 0) + count);
              }
              return counts;
            });
            const selected = createMemo(() => {
              const counts = visits();
              return artistAlbumPreviews(albums(), {
                order: order(),
                view: props.view,
                locale: locale(),
                seed,
                ...(counts && { visits: (album: Album) => counts.get(editionKey(album)) }),
              });
            });
            const fallback = () => albums()[0];
            createEffect(() => {
              const loaded = loadedPreview();
              if (!visible() || !loaded?.scope.snapshot) return;
              const selectedRows = selected();
              const first = fallback();
              const snapshot = loaded.scope.snapshot;
              untrack(() =>
                library.rememberCatalogue(
                  referenceSource(reference),
                  snapshot,
                  "albums",
                  first && !selectedRows.includes(first) ? [...selectedRows, first] : selectedRows,
                ),
              );
            });
            createEffect(() => {
              if (!visible() || library.demo || !scopes[referenceSource(reference)]().session)
                return;
              const covers = new Set(
                selected()
                  .filter((album) => album.cover)
                  .map((album) => album.reference),
              );
              const first = fallback();
              if (first?.cover) covers.add(first.reference);
              const cover = artist().coverRelease;
              if (!first && cover) covers.add(cover);
              for (const album of covers)
                onCleanup(untrack(() => library.prioritizeVisibleArtwork(album, ["cover"])));
            });
            const photo = createMemo(() =>
              artistPresentationImage(props.view, (kind) => library.image(reference, kind)),
            );
            const image = () => {
              const cover = artist().coverRelease;
              return photo() ?? (cover && !fallback() ? library.image(cover, "cover") : undefined);
            };
            return (
              <li
                data-artist-reference={reference}
                ref={(element) => {
                  elements.set(element, setVisible);
                  observer?.observe(element);
                  onCleanup(() => {
                    observer?.unobserve(element);
                    elements.delete(element);
                  });
                }}
              >
                <ArtistCard
                  view={props.view}
                  name={artist().name}
                  href={`#/artist/${encodeURIComponent(reference)}`}
                  metadata={[artist().genre, countryName(artist().countryCode, artist().country)]
                    .filter(Boolean)
                    .join(" · ")}
                  albumCount={
                    loadedPreview() ||
                    !library.publicSnapshot(referenceSource(reference))?.catalogueOnDemand
                      ? albums().length
                      : (artist().principalReleaseCount ?? artist().releaseRefs?.length ?? 0)
                  }
                  image={image()}
                  zoomPhoto={!!photo()}
                  logo={library.image(reference, "logo")}
                  badge={<SourceBadge reference={reference} />}
                  bookmark={
                    <Show when={props.view === "discography"}>
                      <ListenLaterButton reference={reference} title={artist().name} />
                    </Show>
                  }
                  pictureActions={
                    <Show when={props.view === "editorial"}>
                      <CoverPlay reference={reference} title={artist().name} />
                      <PersonalCoverAnnotation
                        mode="favourites"
                        reference={reference}
                        title={artist().name}
                        favourite={false}
                      />
                    </Show>
                  }
                  play={
                    <CoverPlay
                      bookmark={false}
                      reference={reference}
                      title={artist().name}
                      append="badge"
                    />
                  }
                  fallback={
                    <Show
                      when={fallback()}
                      fallback={
                        <div class="artist-presentation-fallback">
                          <Icon name="users" />
                        </div>
                      }
                    >
                      {(album) => <Artwork album={album()} thumbnail />}
                    </Show>
                  }
                >
                  <div class="artist-presentation-thumbnails">
                    <For each={selected()}>
                      {(album: Album) => (
                        <div class="artist-album-preview">
                          <a
                            href={`#/album/${encodeURIComponent(album.reference)}`}
                            title={album.title}
                          >
                            <Artwork album={album} thumbnail />
                          </a>
                          <CoverPlay
                            reference={album.reference}
                            title={album.title}
                            withFavourite
                          />
                        </div>
                      )}
                    </For>
                  </div>
                </ArtistCard>
              </li>
            );
          }}
        </For>
      </ul>
    </>
  );
}
