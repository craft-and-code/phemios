import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  Show,
  untrack,
} from "solid-js";
import { Icon } from "../components/Icon";
import { StationLogo } from "../components/StationLogo";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { readPodcastFeed } from "../platform/desktop";
import { parsePodcastFeed } from "../podcasts/feed";
import { loadRadioLogo } from "../radio/logo-provider";
import { podcastArtworkIndex, podcastArtworkKey } from "./podcast-artwork";
import { artistPresentationImage } from "../library/artist-presentation";
import { referenceSource } from "../library/sources";
import type { useLibrary } from "../library/context";
import type { HomeMediaItem } from "../components/home-dashboard/types";
/** Home reuses resident artwork and the existing reference player; statistics do not invent external media URLs. */
export function createHomeMedia(
  library: ReturnType<typeof useLibrary>,
  current: () => boolean,
  onGenre: ((genre: string) => void) | undefined,
) {
  const [pendingArtwork, setPendingArtwork] = createSignal(0);
  const albumIndex = createMemo(
    () => new Map(library.albums().map((album) => [album.reference, album])),
  );
  const trackIndex = createMemo(
    () =>
      new Map(
        library.publicSnapshot(library.source())?.tracks?.map((track) => [track.reference, track]),
      ),
  );
  const podcastScope = createMemo(() => ({
    owner: library.session(),
    source: library.source(),
    feeds: library.podcastSubscriptions.feeds(),
  }));
  const podcastImages = createDiagnosticRead(podcastScope, (held) =>
    podcastArtworkIndex(held.feeds),
  );
  const artistIndex = createMemo(
    () => new Map(library.artists().map((artist) => [artist.reference, artist])),
  );
  function HomeCatalogueArtwork(props: {
    reference: string;
    artist?: boolean;
    fallbackIcon?: string | undefined;
  }) {
    let root!: HTMLSpanElement;
    const [visible, setVisible] = createSignal(false);
    onMount(() => {
      const observer = new IntersectionObserver(([entry]) =>
        setVisible(entry?.isIntersecting === true),
      );
      observer.observe(root);
      onCleanup(() => observer.disconnect());
    });
    const kind = () => {
      if (!props.artist)
        return albumIndex().get(props.reference)?.cover === false ? undefined : "cover";
      const artist = artistIndex().get(props.reference);
      return artist
        ? artistPresentationImage("discography", (kind) =>
            artist.media?.[kind] ? kind : undefined,
          )
        : "portrait";
    };
    const image = () =>
      props.artist
        ? artistPresentationImage("discography", (kind) => library.image(props.reference, kind))
        : library.image(props.reference, "cover");
    createEffect(() => {
      const selected = kind();
      if (
        visible() &&
        current() &&
        selected &&
        referenceSource(props.reference) === library.source()
      ) {
        const reference = props.reference;
        if (!image() && !library.imageError(reference, selected)) {
          setPendingArtwork((count) => count + 1);
          onCleanup(() => setPendingArtwork((count) => count - 1));
        }
        onCleanup(untrack(() => library.prioritizeHomeArtwork(reference, selected)));
      }
    });
    return (
      <span
        class="home-catalogue-art"
        ref={(value) => {
          root = value;
        }}
      >
        <Show
          when={image()}
          fallback={<Icon name={props.fallbackIcon ?? (props.artist ? "users" : "disc")} />}
        >
          {(url) => <img src={url()} alt="" decoding="async" />}
        </Show>
      </span>
    );
  }
  function artwork(item: HomeMediaItem, fallbackIcon?: string) {
    if (item.kind === "artist") return <HomeCatalogueArtwork reference={item.id} artist />;
    if (item.kind === "album")
      return <HomeCatalogueArtwork reference={item.id} fallbackIcon={fallbackIcon} />;
    if (item.kind === "track") {
      return (
        <Show
          when={item.releaseReference ?? trackIndex().get(item.id)?.release}
          fallback={<Icon name={fallbackIcon ?? "disc"} />}
        >
          {(release) => <HomeCatalogueArtwork reference={release()} fallbackIcon={fallbackIcon} />}
        </Show>
      );
    }
    if (item.kind === "radio") return <StationLogo uuid={item.id} load={loadRadioLogo} />;
    if (item.kind === "podcast") {
      const image = podcastImages.current()?.get(item.id);
      if (image)
        return (
          <img src={image} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        );
      return <PodcastCover id={item.id} />;
    }
    return undefined;
  }
  // Only a displayed historical podcast lacking artwork may reacquire its subscribed RSS.
  // Audio/episodes and listening records stay unchanged; a replaced login retires the result.
  function PodcastCover(props: { id: string }) {
    const [recovered, setRecovered] = createSignal<string>();
    let alive = true,
      attempt: { owner: unknown; source: unknown; url: string } | undefined;
    onCleanup(() => {
      alive = false;
    });
    createEffect(() => {
      const id = props.id;
      const held = podcastScope(),
        actor = library.podcastSubscriptions.capture();
      const active = () =>
        alive &&
        props.id === id &&
        podcastScope().owner === held.owner &&
        podcastScope().source === held.source &&
        actor.current();
      void (async () => {
        try {
          const entries = await Promise.all(
            held.feeds.map(async (feed) => ({ feed, key: await podcastArtworkKey(feed) })),
          );
          if (!active()) return;
          const feed = entries.find((row) => row.key === id)?.feed;
          if (
            !feed ||
            feed.image ||
            (attempt &&
              attempt.owner === held.owner &&
              attempt.source === held.source &&
              attempt.url === feed.url)
          )
            return;
          attempt = { owner: held.owner, source: held.source, url: feed.url };
          const parsed = parsePodcastFeed(await readPodcastFeed(feed.url), feed.url);
          if (!active() || !parsed.image) return;
          const latest = library.podcastSubscriptions.feeds().find((row) => row.url === feed.url);
          if (!latest) return;
          setRecovered(parsed.image);
          if (library.podcastSubscriptions.writable() && !latest.image)
            await actor.cover(feed.url, parsed.image, active);
        } catch {
          /* Optional public artwork failure keeps the podcast icon and audio unaffected. */
        }
      })();
    });
    return (
      <Show when={recovered()} fallback={<Icon name="podcast" />}>
        {(url) => (
          <img src={url()} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        )}
      </Show>
    );
  }
  function open(item: HomeMediaItem) {
    if (!current()) return;
    if (item.kind === "genre") {
      if (onGenre) onGenre(item.title);
      else window.location.hash = "#/genres";
      return;
    }
    if (item.kind === "radio" || item.kind === "podcast") {
      window.location.hash = item.kind === "radio" ? "#/radio" : "#/podcasts";
      return;
    }
    if (
      item.kind &&
      ["album", "track", "artist"].includes(item.kind) &&
      referenceSource(item.id) === library.source()
    )
      window.location.hash = `#/${item.kind}/${encodeURIComponent(item.id)}`;
  }
  function play(item: HomeMediaItem) {
    if (
      current() &&
      item.playable !== false &&
      item.kind &&
      ["album", "track", "artist"].includes(item.kind) &&
      referenceSource(item.id) === library.source()
    )
      void library.player.startReference(item.id, undefined, !item.exactEdition);
  }
  return { artwork, pendingArtwork, open, play };
}
