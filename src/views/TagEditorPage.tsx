import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import { createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { QueueAdd } from "../components/QueueAdd";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { CoverPlayView } from "../components/CoverPlayView";
import { tagPlaybackAction } from "../tag-editor/playback";
import { PlayingBars } from "../components/PlayingBars";
import { TagEditorPanel } from "../tag-editor/TagEditorPanel";
import { readTagSelection } from "../tag-editor/selection";
import { readAlbumVideos } from "../library/album-video";
import type { TagRow } from "../tag-editor/model";
import { engineReference } from "../library/sources";
/** One administrator-owned maintenance workspace includes original audio and adjacent videos. */
export function TagEditorPage() {
  const library = useLibrary(),
    editor = library.tagEditor;
  const [adding, setAdding] = createSignal(false);
  const action = (row: TagRow) =>
    tagPlaybackAction(
      playbackReference(row),
      library.player.state().reference,
      library.player.visualState().status,
    );
  const playbackReference = (row: TagRow) =>
    row.playback
      ? (library.player
          .queue()
          .find(
            (queued) =>
              queued.video?.item.selection_key === row.playback?.video?.item.selection_key &&
              queued.album?.reference === row.playback?.album?.reference,
          )?.reference ?? row.playback.reference)
      : row.reference;
  const playVideo = async (row: TagRow) => {
    const held = row.playback,
      owner = library.session();
    if (!held?.video || !held.album || !owner) return;
    const list = await readAlbumVideos(held.album.reference, owner);
    const item = list?.items.find(
      (video) =>
        (video.selection_key ?? video.id) ===
        (held.video!.item.selection_key ?? held.video!.item.id),
    );
    if (
      !list ||
      !item ||
      library.session() !== owner ||
      !editor.rows().some((current) => current.reference === row.reference)
    )
      return;
    await library.player.startMixedSelection(
      [
        {
          ...held,
          title: row.snapshot.fields.title?.[0] ?? held.title,
          artist: row.snapshot.fields.artist?.[0] ?? held.artist,
          reference: `video:@phemios/${library.source()}/${item.id}`,
          video: { item, stream: list.stream, compact: list.compact },
        },
      ],
      0,
    );
  };
  return (
    <section class="page result-page tag-editor-page">
      <Show
        when={editor.allowed()}
        fallback={
          <Feedback error inline message={t("Cette rubrique est réservée aux administrateurs.")} />
        }
      >
        <TagEditorPanel
          editor={editor}
          adding={adding()}
          picker={
            <>
              <QueueAdd
                source={library.source()}
                onPendingChange={setAdding}
                disabled={!editor.writable()}
                references={() => editor.rows().map((row) => row.reference)}
                includeVideos
                title={t("Ajouter des pistes à l’éditeur")}
                footer={t("Les fichiers restent inchangés jusqu’à votre validation.")}
                selection={(row, owner, current) =>
                  readTagSelection(
                    row,
                    owner,
                    library.albums(),
                    library.artists(),
                    library.trackSources().find((source) => source.source === library.source())
                      ?.scannedAt,
                    current,
                    editor.includeExcluded(),
                  )
                }
                onSelect={async (rows) => {
                  await editor.add(
                    rows.map((row) =>
                      row.video && row.album
                        ? `video:@phemios/${library.source()}/${engineReference(row.album.reference, library.source())}#${row.video.item.selection_key ?? row.video.item.id}`
                        : row.reference,
                    ),
                  );
                }}
              />
            </>
          }
          cover={(row) => (
            <>
              <CatalogueArtwork reference={row.cover_reference ?? row.reference} />
              <CoverPlayView
                reference={playbackReference(row)}
                title={row.file_name}
                action={action(row)}
                disabled={library.player.busy() || !library.player.canStart(playbackReference(row))}
                onPlay={async () => {
                  const current = action(row);
                  if (current !== "play") {
                    await library.player.action(current);
                    return;
                  }
                  if (row.playback) await playVideo(row);
                  else await library.player.startReference(row.reference);
                }}
              />
              <PlayingBars reference={playbackReference(row)} />
            </>
          )}
        />
      </Show>
    </section>
  );
}
