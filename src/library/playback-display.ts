import { t } from "../i18n";
import type { PlayableSelection } from "./playback-selection";
import type { PlaybackState } from "./playback-state";

/** Choose footer metadata without assigning a prepared occurrence a native playback identity. */
export function playbackDisplay(
  current: PlayableSelection | undefined,
  state: Pick<PlaybackState, "status" | "reference">,
  queue: readonly PlayableSelection[],
): PlayableSelection | undefined {
  if (current) return current;
  if (state.status !== "idle" || state.reference) return undefined;
  return queue[0];
}

/** Restored metadata and its cursor remain distinct from an empty player. */
export function playbackStatusLabel(
  state: Pick<PlaybackState, "status" | "position_ms" | "preparation">,
  selected: boolean,
): string {
  return {
    idle: selected
      ? state.position_ms > 0
        ? t("Prêt à reprendre")
        : t("Prêt à lire")
      : t("Choisissez un album ou une piste."),
    connecting:
      state.preparation === "album_normalization"
        ? t("Préparation du niveau sonore de l’album…")
        : t("Connexion du flux audio…"),
    playing: t("Lecture"),
    paused: t("En pause"),
    ended: t("Fin de la sélection"),
    error: t("Lecture interrompue"),
  }[state.status];
}
