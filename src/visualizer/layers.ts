import type { Scene } from "./particles";
/** One mutually exclusive presentation is retained for the Playback workspace. */
export type PlaybackPresentation = Scene | "cover";
/** Account import and live restoration admit the same presentation set and legacy mapping. */
export function parsePlaybackPresentation(value: unknown): PlaybackPresentation | undefined {
  if (value === "dust") return "sphere";
  return typeof value === "string" &&
    ["off", "sphere", "waves", "landscape", "floating", "cover"].includes(value)
    ? (value as PlaybackPresentation)
    : undefined;
}

/** Frequency visibility is independent of the selected decorative scene. */
export function playbackLayers(scene: PlaybackPresentation, spectrum: boolean, available: boolean) {
  return {
    canvas: scene !== "off" && scene !== "cover",
    frequencies: scene !== "cover" && spectrum && available,
  };
}

/** Each lyric presentation retains its own visibility when switching decorative scenes. */
export function playbackWords(
  scene: PlaybackPresentation,
  ordinary: boolean,
  floating = true,
): boolean {
  return scene !== "cover" && (scene === "floating" ? floating : ordinary);
}

/** One control cycles both retained styles before hiding the independent frequency layer. */
export function nextFrequencyMode(visible: boolean, style: "gradient" | "terminal") {
  return !visible
    ? { visible: true, style: "gradient" as const }
    : style === "gradient"
      ? { visible: true, style: "terminal" as const }
      : { visible: false, style: "terminal" as const };
}
