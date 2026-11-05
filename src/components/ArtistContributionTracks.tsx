import { createSignal } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { albumTracks } from "../library/album-tracks";
import { ContributionTracksView } from "./ContributionTracksView";
/** Native disclosure loads exact credited placements only on demand, scoped to this login. */
export function ArtistContributionTracks(props: { album: string; artist: string }) {
  const library = useLibrary();
  const [open, setOpen] = createSignal(false);
  const rows = createDiagnosticRead(
    () => {
      const owner = library.sessionFor(props.album);
      return open() && owner ? { album: props.album, artist: props.artist, owner } : false;
    },
    (scope, admission) =>
      albumTracks(scope.album, { owner: scope.owner, current: admission.current }, scope.artist),
  );
  return (
    <ContributionTracksView
      tracks={rows.current() ?? []}
      loading={rows.pending()}
      error={rows.error()}
      onOpen={setOpen}
    />
  );
}
