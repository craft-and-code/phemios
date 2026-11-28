import { t } from "../i18n";
import { createEffect, onCleanup, untrack } from "solid-js";
import type { useLibrary } from "./context";
import { referenceSource } from "./sources";
import type { PlayableSelection } from "./playback-selection";
import type { PlaybackState } from "./playback-state";

/** Resolve the opened transport from its own snapshot, including older native hosts. */
export function observedPlaybackMode(
  state: Pick<PlaybackState, "device" | "policy" | "source" | "transport">,
): PlaybackState["policy"] {
  if (state.device === "@hqplayer") return "hqplayer";
  if (state.source === "cd") return state.policy ?? "without-effects";
  if (state.transport === "dop") return "dop";
  if (state.transport === "integer") return "bit-perfect";
  return state.policy;
}

/** Same labels for the selected and reported mode, with an explicit unknown state. */
export const playbackModeLabel = (policy?: string) =>
  ({
    hqplayer: "HQPlayer",
    dsp: t("DSP"),
    "without-effects": t("Sans DSP"),
    dop: t("DSD via DoP"),
    "bit-perfect": t("PCM entier"),
  })[policy ?? ""] ?? t("Non renseigné");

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

/** An engaged queue identifies the exact visit; direct listening marks only the first matching prepared station. */
export function radioQueueOccurrence(
  rows: readonly { index: number; radio?: { uuid: string } | undefined }[],
  uuid: string | undefined,
  activeIndex: number | undefined,
): number | undefined {
  if (!uuid) return;
  return rows.find(
    (row) => row.radio?.uuid === uuid && (activeIndex === undefined || row.index === activeIndex),
  )?.index;
}

/** The visible transport can request a saved edition before its catalogue row is loaded. */
export function createPlaybackArtwork(
  library: Pick<
    ReturnType<typeof useLibrary>,
    "demo" | "sessionFor" | "publicSnapshot" | "prioritizeHomeArtwork" | "image" | "imageError"
  >,
  cover: () => PlayableSelection["album"] | undefined,
) {
  const artwork = () => {
    const album = cover();
    if (!album || library.demo) return;
    // Playback projections and older bookmarks may record an unknown cover as absent.
    const { reference } = album;
    const owner = library.sessionFor(reference);
    if (!owner) return;
    const snapshot = library.publicSnapshot(referenceSource(reference));
    return {
      reference,
      ready: snapshot?.server === owner.server && snapshot.accountId === owner.account.id,
    };
  };
  createEffect(() => {
    const current = artwork();
    if (current?.ready)
      onCleanup(untrack(() => library.prioritizeHomeArtwork(current.reference, "cover")));
  });
  return () => {
    const current = artwork();
    return (
      !!current &&
      !library.image(current.reference, "cover") &&
      (!current.ready || !library.imageError(current.reference, "cover"))
    );
  };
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
