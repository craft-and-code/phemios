/** WebKit buffers PCM independently when the audible video is routed through Web Audio.
 * Measure an audio-only element on a silent branch there. The picture and audible
 * soundtrack stay on the original native media clock, including after a seek. */
export function observeVideoLevel(
  video: HTMLVideoElement,
  report: (level: number) => void,
  nativeSound = false,
) {
  let context: AudioContext | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let analyser: AnalyserNode | undefined;
  let auxiliary: HTMLAudioElement | undefined;
  let retired = false,
    starting = false;
  let generation = 0;
  const samples = new Float32Array(1024);
  const playable = () => !retired && !video.paused && !video.ended && !video.seeking;
  function stop() {
    generation++;
    clearInterval(timer);
    timer = undefined;
    auxiliary?.pause();
    report(0);
  }
  function releaseAuxiliary() {
    if (!auxiliary) return;
    auxiliary.pause();
    auxiliary.removeAttribute("src");
    auxiliary.load();
    auxiliary = undefined;
    analyser = undefined;
    if (context) void context.close().catch(() => {});
    context = undefined;
  }
  async function start() {
    if (!playable() || starting || timer || typeof AudioContext === "undefined") return;
    starting = true;
    const ticket = generation;
    try {
      context ??= new AudioContext();
      const held = context;
      if (held.state !== "running") await held.resume();
      if (!playable() || held !== context || held.state !== "running") return;
      if (!analyser) {
        const tap = held.createAnalyser();
        tap.fftSize = samples.length;
        if (nativeSound) {
          auxiliary = new Audio();
          auxiliary.preload = "none";
          auxiliary.crossOrigin = "anonymous";
          // Set the silent route before supplying a source or requesting playback.
          const silent = held.createGain();
          silent.gain.value = 0;
          held.createMediaElementSource(auxiliary).connect(tap);
          tap.connect(silent).connect(held.destination);
          auxiliary.src = video.currentSrc.split("#")[0] + "#t=" + video.currentTime;
        } else {
          const audio = held.createMediaElementSource(video);
          audio.connect(held.destination);
          audio.connect(tap);
        }
        analyser = tap;
      }
      if (auxiliary) {
        if (
          auxiliary.readyState >= auxiliary.HAVE_METADATA &&
          Math.abs(auxiliary.currentTime - video.currentTime) > 0.25
        )
          auxiliary.currentTime = video.currentTime;
        auxiliary.playbackRate = video.playbackRate;
        await auxiliary.play();
        if (!playable() || held !== context) return;
      }
      timer = setInterval(() => {
        analyser!.getFloatTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) energy += sample * sample;
        report(
          video.muted || !video.volume
            ? 0
            : Math.sqrt(energy / samples.length) * (auxiliary ? video.volume : 1),
        );
      }, 80);
    } catch {
      // Unavailable metering must never delay or silence the player's native output.
    } finally {
      starting = false;
      if (ticket !== generation && playable()) void start();
    }
  }
  function seeking() {
    stop();
    releaseAuxiliary();
  }
  const onPlaying = () => {
    void start();
  };
  video.addEventListener("playing", onPlaying);
  video.addEventListener("seeked", onPlaying);
  video.addEventListener("seeking", seeking);
  for (const type of ["waiting", "pause", "ended"]) video.addEventListener(type, stop);
  void start();
  return () => {
    retired = true;
    stop();
    video.removeEventListener("playing", onPlaying);
    video.removeEventListener("seeked", onPlaying);
    video.removeEventListener("seeking", seeking);
    for (const type of ["waiting", "pause", "ended"]) video.removeEventListener(type, stop);
    releaseAuxiliary();
    if (context) void context.close().catch(() => {});
  };
}
