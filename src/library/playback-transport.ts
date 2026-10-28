import { t } from "../i18n";
import type { PlaybackState } from "./playback-state";
/** Describe the admitted native transport, never the desired next output policy. */
export function playbackTransport(state: PlaybackState): string {
  if (
    state.transport !== "dop" ||
    !["connecting", "playing", "paused"].includes(state.status) ||
    !state.source_rate ||
    state.sample_rate !== state.source_rate / 16
  )
    return "";
  return `${t("DSD via DoP · sans conversion PCM")} · DSD${state.source_rate / 44100} · ${state.sample_rate} Hz`;
}
