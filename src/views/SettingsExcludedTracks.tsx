import { useLibrary } from "../library/context";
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
  return (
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
  );
}
