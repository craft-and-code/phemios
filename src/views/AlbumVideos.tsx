import { annotationScope } from "../library/annotation-scope";
import { parseAnnotationResponse } from "../library/annotation-loading";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "../library/sources";
import { createMemo, createSignal, onCleanup, Show } from "solid-js";
import { AlbumVideosView } from "../components/AlbumVideosView";
import { Feedback } from "../components/Feedback";
import { queueAppendReason } from "../library/queue-append-policy";
import { readAlbumVideos } from "../library/album-video";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import type { Album } from "../library/types";

/** Play an existing clip occurrence when the displayed edition is already in the queue. */
export function AlbumVideos(props: { album: Album; audioCount: number | undefined }) {
  const library = useLibrary();
  const identity = annotationScope(
    () => props.album.reference,
    () => library.sessionFor(props.album.reference),
  );
  const scope = createMemo(() => {
    const { reference, session: owner } = identity();
    return owner ? { reference, owner, policy: library.parental.viewScope() } : false;
  });
  const read = createDiagnosticRead(scope, ({ reference, owner }) =>
    readAlbumVideos(reference, owner),
  );
  const [saving, setSaving] = createSignal<ReturnType<typeof scope>>();
  const [failure, setFailure] = createSignal<{
    scope: ReturnType<typeof scope>;
    message: string;
  }>();
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const writable = () => {
    const held = scope();
    return held && ["admin", "user"].includes(held.owner.account.role) && saving() !== held;
  };
  async function toggle(index: number) {
    const held = scope(),
      list = read.current(),
      id = list?.items[index]?.selection_key;
    if (!held || !list?.excluded || !id || !writable()) return;
    setSaving(held);
    setFailure(undefined);
    try {
      const answer = await requestAede(
        "/api/me/v1/annotation",
        { ref: held.reference },
        "PUT",
        { video_exclusion: { id, hidden: !list.excluded.includes(id) } },
        referenceSource(held.reference),
        held.owner,
      );
      if (!alive || scope() !== held) return;
      const saved = parseAnnotationResponse(answer, held.reference);
      read.acceptWrite(held, { ...list, excluded: saved?.excluded_videos ?? [] });
      library.updateAnnotation(held.reference, saved);
    } catch (error) {
      if (alive && held === scope())
        setFailure({
          scope: held,
          message: error instanceof Error ? error.message : String(error),
        });
    } finally {
      if (alive && saving() === held) setSaving(undefined);
    }
  }
  return (
    <>
      <Show when={read.current()?.items.length && props.audioCount !== undefined}>
        <AlbumVideosView
          items={read.current()!.items}
          audioCount={props.audioCount!}
          excluded={read.current()?.excluded}
          disabled={!writable()}
          onToggle={(index) => void toggle(index)}
          scope={scope() || undefined}
          appendReason={queueAppendReason(props.album.reference, {
            role: library.player.canStart(props.album.reference)
              ? library.sessionFor(props.album.reference)?.account.role
              : undefined,
            busy: library.player.busy() || library.player.appending(),
            device: library.player.device(),
            first: library.player.queue()[0]?.reference,
          })}
          onAppend={async (index) => {
            const held = scope(),
              list = read.current();
            if (!held || !list) return 0;
            return library.player.appendAlbumVideo(props.album, list, index, props.audioCount!);
          }}
          onSelect={(index) => {
            const held = scope(),
              list = read.current();
            const video = list?.items[index];
            if (!held || !list || !video) return;
            const queued = library.player
              .queue()
              .find(
                (row) => row.album?.reference === held.reference && row.video?.item.id === video.id,
              );
            if (queued) {
              void library.player.playQueueOccurrence(queued.index);
              return;
            }
            library.player.dismissAlbumVideos();
            library.player.suspendMixedQueue();
            library.albumVideo.start({
              album: props.album,
              owner: held.owner,
              list,
              index,
              firstNumber: props.audioCount! + 1,
              albumTotal: props.audioCount! + list.items.length,
              follow: false,
            });
          }}
        />
      </Show>
      <Feedback
        message={read.error() || (failure()?.scope === scope() ? (failure()?.message ?? "") : "")}
        error
      />
    </>
  );
}
