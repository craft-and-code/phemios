import { createMemo, type Accessor } from "solid-js";
import { requestAede } from "../platform/desktop";
import { isAedeConnectionError } from "./aede-availability";
import { albumTrackDetails } from "./album-tracks";
import { createDiagnosticRead } from "./diagnostic-read";
import type { PlayableSelection } from "./playback-selection";
import { queueDuration } from "./queue-duration";
import type { AccountSession, Snapshot } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { parseTrackDetail } from "./track-detail";

type QueueRow = Pick<PlayableSelection, "reference" | "album" | "radio" | "video" | "durationMs">;

/** Resolve older queue rows off the playback path, with one read per distinct missing edition. */
export function createQueueDurationRead(
  queue: Accessor<readonly QueueRow[]>,
  snapshot: (source: SourceId) => Snapshot | undefined,
  session: (source: SourceId) => AccountSession | undefined,
) {
  const rows = createMemo(() => queue().filter((row) => !row.radio));
  const sources = (["local", "server"] as const).map((source) => {
    const resident = createMemo(
      () => new Map(snapshot(source)?.tracks?.map((track) => [track.reference, track.duration_ms])),
    );
    const targets = createMemo(
      () => {
        const times = resident();
        const missing = rows()
          .filter(
            (row) =>
              row.durationMs === undefined &&
              row.reference.startsWith("track:") &&
              referenceSource(row.reference) === source &&
              !times.has(row.reference),
          )
          .map((row) => row.album?.reference ?? row.reference);
        return [...new Set(missing)].sort();
      },
      undefined,
      { equals: (a, b) => a.length === b.length && a.every((ref, index) => ref === b[index]) },
    );
    const exact = createDiagnosticRead(
      () => {
        const refs = targets();
        if (!refs.length) return false;
        const owner = session(source);
        const catalogue = snapshot(source);
        return owner && catalogue ? { owner, catalogue, refs } : false;
      },
      async ({ owner, refs }, { current }) => {
        const result = new Map<string, number | null>();
        let failure: unknown;
        for (const ref of refs) {
          if (!current()) return;
          try {
            if (ref.startsWith("release:")) {
              const { tracks } = await albumTrackDetails(ref, { owner, current });
              for (const track of tracks) result.set(track.reference, track.duration_ms);
            } else {
              const raw = await requestAede("/api/v1/track", { ref }, "GET", null, source, owner);
              result.set(ref, parseTrackDetail(raw, ref).duration_ms);
            }
          } catch (error) {
            failure ??= error;
            if (isAedeConnectionError(error)) break;
          }
        }
        if (!result.size && failure) throw failure;
        return result;
      },
    );
    return { resident, exact };
  });
  const durations = createMemo(
    () =>
      new Map(
        sources.flatMap(({ resident, exact }) => [...resident(), ...(exact.current() ?? [])]),
      ),
  );
  return {
    total: createMemo(() => queueDuration(rows(), durations())),
    durationMs: (reference: string) => durations().get(reference),
    hasTracks: () => rows().length > 0,
    pending: () => sources.some(({ exact }) => exact.pending()),
  };
}
