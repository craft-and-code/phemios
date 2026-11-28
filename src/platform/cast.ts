/** Native desktop windows can be shared as a screen; previews expose no browser casting. */
export function castPresentation(
  native: boolean,
  browser: Pick<Navigator, "platform" | "userAgent" | "maxTouchPoints">,
): "screen" | undefined {
  if (
    /Android|iPhone|iPad|iPod|Mobile/i.test(browser.userAgent) ||
    (browser.platform === "MacIntel" && browser.maxTouchPoints > 1)
  )
    return;
  if (native) return "screen";
}
