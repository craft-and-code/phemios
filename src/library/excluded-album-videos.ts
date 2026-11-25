import { createEffect, createMemo, createSignal, on, onCleanup, type Accessor } from "solid-js";
import { createDiagnosticRead } from "./diagnostic-read";
import { readAlbumVideos } from "./album-video";
import { parseAnnotationResponse } from "./annotation-loading";
import type { AccountSession, Annotation } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { requestAede } from "../platform/desktop";
import { EXCLUDED_VIDEO_PAGE_SIZE, type ExcludedVideoAlbum } from "./excluded-album-videos-model";
/** Reuse the complete private annotation snapshot; fetch only one bounded page of affected albums. */
export function createExcludedAlbumVideos(library: {
  source: Accessor<SourceId>;
  session: Accessor<AccountSession | undefined>;
  annotations: Readonly<Record<string, Annotation | undefined>>;
  ready: Accessor<boolean>;
  publish: (reference: string, saved: Annotation | null) => void;
}) {
  const [offset, setOffset] = createSignal(0);
  const [saving, setSaving] = createSignal<string>();
  const [failure, setFailure] = createSignal("");
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const albums = createMemo(() =>
    Object.entries(library.annotations)
      .filter(
        ([ref, row]) =>
          ref.startsWith("release:") &&
          referenceSource(ref) === library.source() &&
          !!row?.excluded_videos?.length,
      )
      .map(([reference, row]) => ({
        reference,
        title: row!.catalogue_title ?? reference,
        // Observe individual IDs as well as length when a write swaps exclusions.
        excluded: [...row!.excluded_videos!],
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  );
  createEffect(
    on(
      [library.source, library.session],
      () => {
        setOffset(0);
        setSaving(undefined);
        setFailure("");
      },
      { defer: true },
    ),
  );
  createEffect(() => {
    const last =
      Math.max(0, Math.ceil(albums().length / EXCLUDED_VIDEO_PAGE_SIZE) - 1) *
      EXCLUDED_VIDEO_PAGE_SIZE;
    if (offset() > last) setOffset(last);
  });
  const scope = createMemo(() => {
    const owner = library.session();
    return owner && library.ready()
      ? {
          owner,
          source: library.source(),
          albums: albums().slice(offset(), offset() + EXCLUDED_VIDEO_PAGE_SIZE),
        }
      : false;
  });
  const read = createDiagnosticRead(scope, async (held, admission) => {
    const result: ExcludedVideoAlbum[] = [];
    for (const album of held.albums) {
      if (!admission.current()) break;
      const videos = await readAlbumVideos(album.reference, held.owner);
      if (!admission.current()) break;
      const items =
        videos?.items.filter((video) =>
          videos.excluded?.includes(video.selection_key ?? video.id),
        ) ?? [];
      if (items.length) result.push({ reference: album.reference, title: album.title, items });
    }
    return result;
  });
  async function include(reference: string, id: string) {
    const held = scope();
    if (
      disposed ||
      !held ||
      saving() ||
      !["admin", "user"].includes(held.owner.account.role) ||
      !read
        .current()
        ?.some(
          (album) =>
            album.reference === reference &&
            album.items.some((video) => (video.selection_key ?? video.id) === id),
        )
    )
      return;
    const current = () =>
      !disposed && library.source() === held.source && library.session() === held.owner;
    setSaving(id);
    setFailure("");
    try {
      const answer = await requestAede(
        "/api/me/v1/annotation",
        { ref: reference },
        "PUT",
        { video_exclusion: { id, hidden: false } },
        held.source,
        held.owner,
      );
      if (!current()) return;
      library.publish(reference, parseAnnotationResponse(answer, reference));
    } catch (error) {
      if (current()) setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      if (!disposed && library.session() === held.owner) setSaving(undefined);
    }
  }
  return {
    items: () => read.current() ?? [],
    total: () => albums().length,
    offset,
    setOffset,
    pending: read.pending,
    refresh: () => {
      setFailure("");
      return read.refetch();
    },
    include,
    saving,
    writable: () => ["admin", "user"].includes(library.session()?.account.role ?? ""),
    error: () => failure() || read.error(),
  };
}
