import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import { createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { QueueAdd } from "../components/QueueAdd";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { CoverPlayView } from "../components/CoverPlayView";
import { tagEditorPlayback } from "../tag-editor/playback-controller";
import { PlayingBars } from "../components/PlayingBars";
import { TagEditorPanel } from "../tag-editor/TagEditorPanel";
import { readTagSelection } from "../tag-editor/selection";
import { engineReference } from "../library/sources";
/** One administrator-owned maintenance workspace includes original audio and adjacent videos. */
export function TagEditorPage() {
  const library = useLibrary(),
    editor = library.tagEditor;
  const [adding, setAdding] = createSignal(false);
  const playback = tagEditorPlayback(library);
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
                reference={playback.reference(row)}
                title={row.file_name}
                action={playback.action(row)}
                disabled={
                  library.player.busy() || !library.player.canStart(playback.reference(row))
                }
                onPlay={async () => {
                  await playback.play(row);
                }}
              />
              <PlayingBars reference={playback.reference(row)} />
            </>
          )}
        />
      </Show>
    </section>
  );
}
