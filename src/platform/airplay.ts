/** Only the native Mac bridge may open Settings; Apple browsers use Control Centre. */
export type AirPlayRoute = "coreaudio" | "control-center" | "presentation";
export function airPlayRoute(
  capabilities: readonly string[] | undefined,
  browser: Pick<Navigator, "platform" | "userAgent">,
): AirPlayRoute | undefined {
  if (capabilities?.includes("macos_presentation_v1")) return "presentation";
  if (capabilities?.includes("macos_airplay_v1")) return "coreaudio";
  if (!capabilities?.includes("web_session_read")) return;
  if (
    /^(iPhone|iPod|iPad|Mac)/.test(browser.platform) ||
    /iPhone|iPod|iPad/.test(browser.userAgent)
  )
    return "control-center";
}
