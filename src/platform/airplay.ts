/** Only declared native Mac capabilities expose AirPlay routes. */
export type AirPlayRoute = "coreaudio" | "presentation";
export function airPlayRoute(
  capabilities: readonly string[] | undefined,
): AirPlayRoute | undefined {
  if (capabilities?.includes("macos_presentation_v1")) return "presentation";
  if (capabilities?.includes("macos_airplay_v1")) return "coreaudio";
}
