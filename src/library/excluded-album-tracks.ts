import { createMemo, onCleanup, type Accessor } from "solid-js";
import { t } from "../i18n";
import { createPersonalTracks, type PersonalTrackScope } from "./personal-tracks";
import { supportsAlbumVisibilityQuery } from "./album-visibility";
import type { AccountSession, Annotation } from "./server";
import type { TrackSource } from "./combined-tracks";
import { referenceSource, type SourceId } from "./sources";
/** The server selects omissions; resident annotations only invalidate a confirmed page after edits. */
export function createExcludedAlbumTracks(
  library: {
    source: Accessor<SourceId>;
    session: Accessor<AccountSession | undefined>;
    trackSources: Accessor<readonly TrackSource[]>;
    annotations: Readonly<Record<string, Annotation | undefined>>;
  },
  read: (scope: PersonalTrackScope, offset: number) => Promise<unknown>,
  available: (scope: PersonalTrackScope) => Promise<boolean> = (scope) =>
    supportsAlbumVisibilityQuery(scope.source, scope.owner),
) {
  const annotations = createMemo(() =>
    JSON.stringify(
      Object.entries(library.annotations)
        .filter(([ref]) => ref.startsWith("track:") && referenceSource(ref) === library.source())
        .map(([ref, value]) => [ref, value?.album_hidden === true] as const)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
  const sourceInfo = createMemo(() =>
    library.trackSources().find((row) => row.source === library.source()),
  );
  const catalogue = createMemo(() => JSON.stringify(sourceInfo()) ?? "");
  const scannedAt = createMemo(() => sourceInfo()?.scannedAt);
  const scope = createMemo<PersonalTrackScope | undefined>(() => {
    const owner = library.session();
    return owner
      ? {
          owner,
          source: library.source(),
          expression: "track.album_hidden:true",
          catalogue: catalogue(),
          annotations: annotations(),
          scannedAt: scannedAt(),
        }
      : undefined;
  });
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  return createPersonalTracks(scope, async (held, offset) => {
    const supported = await available(held);
    if (disposed || scope() !== held) return undefined;
    if (!supported)
      throw new Error(t("Mettez à jour puis redémarrez Aède pour retrouver les pistes exclues."));
    return read(held, offset);
  });
}
