/** Chrome casts tabs on desktop. Native desktop windows can instead be shared as a screen. */
export function castPresentation(
  native: boolean,
  browser: Pick<Navigator, "platform" | "userAgent" | "maxTouchPoints">,
): "screen" | "tab" | undefined {
  if (
    /Android|iPhone|iPad|iPod|Mobile/i.test(browser.userAgent) ||
    (browser.platform === "MacIntel" && browser.maxTouchPoints > 1)
  )
    return;
  if (native) return "screen";
  if (/Chrome\//.test(browser.userAgent) && !/Edg\/|OPR\//.test(browser.userAgent)) return "tab";
}
