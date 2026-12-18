import type { Route } from "./routes";
/** Buffering belongs to an accepted stream: pause it rather than starting another queue. */
export function playbackToggleAction(status: string): "pause" | "resume" | "start" {
  return status === "playing" || status === "connecting"
    ? "pause"
    : status === "paused"
      ? "resume"
      : "start";
}
/** Stop can retire a buffering or failed transport as well as an audible one. */
export function canStopPlayback(status: string): boolean {
  return ["playing", "paused", "connecting", "ended", "error"].includes(status);
}
/** A detail selection wins; Cover Flow's front album precedes other visible Play controls. */
export function contextualReference(
  detail: string,
  rows: readonly { reference: string; disabled: boolean; central: boolean; visible: boolean }[],
): string {
  if (detail) return detail;
  const available = rows.filter((row) => row.visible && !row.disabled && row.reference);
  return (available.find((row) => row.central) ?? available[0])?.reference ?? "";
}
/** Repeat belongs to an active local transport, never just an authenticated library. */
export function repeatDisabled(
  status: string,
  busy: boolean,
  ready: boolean,
  external: boolean,
): boolean {
  return busy || !ready || external || !["playing", "paused"].includes(status);
}

/** Navigation cannot replace the programme that owns footer information and transport. */
export function footerTransport(input: {
  /** Legacy navigation hints do not determine the displayed transport. */
  queueView?: boolean;
  queued?: boolean;
  podcast: boolean;
  radio: boolean;
}): "catalog" | "podcast" | "radio" {
  return input.podcast ? "podcast" : input.radio ? "radio" : "catalog";
}

/** Detail routes retain their origin menu; this identity does not grant footer ownership. */
export function isQueueWorkspace(route: Route): boolean {
  return route.kind === "section" && route.section === "playlists";
}
