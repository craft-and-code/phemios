/** A live cover toggles its exact current source; another row always starts its own programme. */
export function tagPlaybackAction(
  reference: string,
  current: string,
  status: string,
): "play" | "pause" | "resume" {
  if (reference !== current) return "play";
  return status === "playing" ? "pause" : status === "paused" ? "resume" : "play";
}
