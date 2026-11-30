import { batch, createMemo, createSignal } from "solid-js";
import type { PlayableSelection } from "../library/playback-selection";
import type { Artist } from "../library/types";
/** Successful choices follow exact files; only known complete albums/discographies cover other tabs. */
export function createPickerAdditions(
  target?: () => readonly string[] | undefined,
  artists?: () => readonly Artist[],
) {
  const [choices, setChoices] = createSignal<ReadonlyMap<string, readonly string[]>>(new Map());
  const [known, setKnown] = createSignal<ReadonlyMap<string, PlayableSelection>>(new Map());
  const live = createMemo(
    () => new Set(target?.() ?? [...choices().values()].flat().concat([...known().keys()])),
  );
  const coverage = createMemo(() => {
    const releases = new Map<
      string,
      { artist: string | null; total: number | undefined; tracks: Set<string> }
    >();
    for (const row of known().values()) {
      if (!live().has(row.reference) || !row.album || row.video || row.radio) continue;
      const album = row.album;
      const release = releases.get(album.reference) ?? {
        artist: album.artist,
        total: album.trackCount,
        tracks: new Set<string>(),
      };
      release.tracks.add(row.reference);
      releases.set(album.reference, release);
    }
    const albums = new Set<string>(),
      discographies = new Map<string, Set<string>>();
    for (const [reference, release] of releases) {
      if (!release.total || release.tracks.size !== release.total) continue;
      albums.add(reference);
      if (release.artist) {
        const editions = discographies.get(release.artist) ?? new Set<string>();
        editions.add(reference);
        discographies.set(release.artist, editions);
      }
    }
    return { albums, discographies };
  });
  return {
    includes(key: string, reference?: string, releaseCount?: number) {
      if (reference && live().has(reference)) return true;
      const references = choices().get(key);
      if (
        references &&
        (!target?.() || (references.length > 0 && references.every((ref) => live().has(ref))))
      )
        return true;
      if (!reference) return false;
      if (coverage().albums.has(reference)) return true;
      const total =
        releaseCount ??
        artists?.().find((artist) => artist.reference === reference)?.principalReleaseCount;
      return !!total && coverage().discographies.get(reference)?.size === total;
    },
    record(
      key: string,
      references: readonly string[] = [],
      rows: readonly PlayableSelection[] = [],
    ) {
      const current = target?.();
      batch(() => {
        setChoices((previous) => {
          const next = new Map(
            [...previous].filter(
              ([, refs]) => !current || refs.some((ref) => current.includes(ref)),
            ),
          );
          next.set(key, [...new Set(references)]);
          return next;
        });
        setKnown(
          (previous) =>
            new Map([
              ...[...previous].filter(([ref]) => !current || current.includes(ref)),
              ...rows.map((row) => [row.reference, row] as const),
            ]),
        );
      });
    },
    remove(references: readonly string[]) {
      batch(() => {
        setChoices(
          (previous) =>
            new Map(
              [...previous].filter(([, refs]) => !refs.some((ref) => references.includes(ref))),
            ),
        );
        setKnown((previous) => new Map([...previous].filter(([ref]) => !references.includes(ref))));
      });
    },
    clear: () =>
      batch(() => {
        setChoices(new Map());
        setKnown(new Map());
      }),
  };
}
