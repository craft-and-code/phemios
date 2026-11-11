/** Direct media silence must also hold on hosts that ignore software volume changes. */
export function setMediaGain(media: HTMLMediaElement, gain: number) {
  if (gain === 0) media.muted = true;
  media.volume = gain;
  if (gain > 0) media.muted = false;
}
