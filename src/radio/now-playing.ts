import { createEffect, createSignal, onCleanup } from "solid-js";

export interface RadioTrack {
  title: string;
  artist?: string | null;
  album?: string | null;
  durationSeconds?: number | null;
  source: "icy" | "azuracast";
}

/** Preserve the stream label verbatim and combine only the separately supplied fields. */
export function radioTrackTitle(track: RadioTrack): string {
  return track.artist ? `${track.artist} — ${track.title}` : track.title;
}

/** Share one metadata probe for the active radio across the tuner, Playback and listening history. */
export function createRadioNowPlaying(
  station: () => string | undefined,
  read: (uuid: string) => Promise<RadioTrack | null>,
) {
  const [title, setTitle] = createSignal<{ visit: string; track: RadioTrack }>();
  createEffect(() => {
    const uuid = station();
    setTitle(undefined);
    if (!uuid) return;
    const selected = uuid;
    let active = true,
      emptyReads = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      let value: RadioTrack | null = null;
      try {
        value = await read(selected);
      } catch {
        // Metadata is optional. A failed probe cannot interrupt playback.
      }
      if (!active) return;
      emptyReads = value ? 0 : emptyReads + 1;
      if (value) setTitle({ visit: selected, track: value });
      else if (emptyReads >= 2) setTitle(undefined);
      // A station switch can leave the preceding native probe occupying its worker briefly.
      timer = setTimeout(check, value ? 20_000 : emptyReads <= 2 ? 5_000 : 45_000);
    }
    void check();
    onCleanup(() => {
      active = false;
      clearTimeout(timer);
    });
  });
  return () => {
    const current = title();
    return current && current.visit === station() ? current.track : undefined;
  };
}
