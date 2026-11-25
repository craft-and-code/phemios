import { createEffect, on } from "solid-js";
import { useLibrary } from "../library/context";
import { createExcludedAlbumVideos } from "../library/excluded-album-videos";
import { ExcludedAlbumVideosView } from "../components/ExcludedAlbumVideosView";
import { createExcludedAlbumTracks } from "../library/excluded-album-tracks";
import { requestAede } from "../platform/desktop";
import { AlbumTrackVisibility } from "../components/AlbumTrackVisibility";
import { ExcludedAlbumTracksView } from "../components/ExcludedAlbumTracksView";
/** Every read and reversible write retains the selected source's immutable account session. */
export function SettingsExcludedTracks() {
  const library = useLibrary();
  const rows = createExcludedAlbumTracks(library, (scope, offset) =>
    requestAede(
      "/api/me/v1/search",
      { expression: scope.expression, offset: String(offset), limit: "50" },
      "GET",
      null,
      scope.source,
      scope.owner,
    ),
  );
  const videos = createExcludedAlbumVideos({
    source: library.source,
    session: library.session,
    annotations: library.annotations,
    ready: () =>
      !library.annotationStatus(library.source()).pending &&
      !library.annotationStatus(library.source()).error,
    publish: library.updateAnnotation,
  });
  createEffect(
    on([library.source, library.session], ([source, owner]) => {
      if (owner) void library.refreshAnnotations(source);
    }),
  );
  return (
    <>
      <ExcludedAlbumTracksView
        source={library.source()}
        sources={library.origins()}
        connected={!!library.session()}
        rows={rows.items()}
        total={rows.total()}
        offset={rows.offset()}
        pending={rows.pending()}
        error={rows.error()}
        onSource={library.chooseSource}
        onRefresh={() => void rows.refresh()}
        onOffset={rows.setOffset}
        inclusion={(track) => (
          <AlbumTrackVisibility
            reference={track.reference}
            title={track.title}
            supported
            hidden
            onChanged={() => void rows.refresh()}
          />
        )}
      />
      <ExcludedAlbumVideosView
        connected={!!library.session()}
        items={videos.items()}
        total={videos.total()}
        offset={videos.offset()}
        pending={videos.pending() || library.annotationStatus(library.source()).pending}
        error={library.annotationStatus(library.source()).error || videos.error()}
        disabled={!videos.writable() || !!videos.saving()}
        onRefresh={() => {
          void library.refreshAnnotations(library.source()).then(() => videos.refresh());
        }}
        onOffset={videos.setOffset}
        onInclude={(reference, id) => void videos.include(reference, id)}
      />
    </>
  );
}
