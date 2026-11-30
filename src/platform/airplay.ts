/** Only declared native Mac capabilities expose AirPlay routes. */
export type AirPlayRoute = "coreaudio" | "presentation" | "sender";
export function airPlayRoute(
  capabilities: readonly string[] | undefined,
): AirPlayRoute | undefined {
  if (capabilities?.includes("macos_airplay_sender_v1")) return "sender";
  if (capabilities?.includes("macos_presentation_v1")) return "presentation";
  if (capabilities?.includes("macos_airplay_v1")) return "coreaudio";
}

/** Both native presentation routes support the independent TV surface and native Cast control. */
export function airPlayPresentation(route: AirPlayRoute | undefined) {
  return route === "presentation" || route === "sender";
}
