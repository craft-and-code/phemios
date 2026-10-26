/** Retire browser radio/podcast audio with the credential bridge, including pagehide/BFCache entry. */
export function bindWebMediaRetirement(stop: () => void, target: EventTarget = window) {
  target.addEventListener("phemios-web-session-retired", stop);
  return () => target.removeEventListener("phemios-web-session-retired", stop);
}
