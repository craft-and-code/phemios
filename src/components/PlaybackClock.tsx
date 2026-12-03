import { t } from "../i18n";
import { trackDuration } from "../library/detail-format";
/** The track clock is independent of the receiver's continuous live-stream timeline. */
export function PlaybackClock(props: { position: number; duration: number | null | undefined }) {
  return (
    <output class="playback-tv-clock" aria-label={t("Position de lecture")}>
      {trackDuration(props.position)} / {trackDuration(props.duration ?? null)}
    </output>
  );
}
