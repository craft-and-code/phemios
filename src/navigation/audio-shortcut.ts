import { canStopPlayback, footerTransport, playbackToggleAction } from "./contextual-play";
import type { createPlayback } from "../library/playback";
import type { createRadioPlayback } from "../radio/playback";
import type { createPodcastPlayback } from "../podcasts/playback";
import type { createAlbumVideoPlayback } from "../library/album-video-playback";
type Video = ReturnType<typeof createAlbumVideoPlayback>;
type Dvd = {
  active: () => boolean;
  playing: () => boolean;
  busy: () => boolean;
  selection: () => { media: { chapter: number; chapters: number } } | undefined;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  control: (command: { kind: "chapter"; index: number }) => Promise<void>;
  mute: () => Promise<void>;
};
type Audio = {
  dvd?: Dvd;
  albumVideo?: Pick<Video, "current" | "mute" | "stop" | "step">;
  player: Pick<
    ReturnType<typeof createPlayback>,
    "busy" | "state" | "toggleMute" | "canStep" | "action"
  > & {
    radioQueueActive: () => boolean;
  };
  radio: Pick<ReturnType<typeof createRadioPlayback>, "station" | "mute" | "stop">;
  podcast: Pick<ReturnType<typeof createPodcastPlayback>, "episode" | "mute" | "stop">;
};
/** Route global transport shortcuts; report a native queue step refused by the footer. */
export async function controlAudioShortcut(
  action: "mute" | "stop" | "next" | "previous",
  audio: Audio,
) {
  const { player, podcast, radio, albumVideo, dvd } = audio;
  if (dvd?.active()) {
    if (action === "mute") await dvd.mute();
    else if (action === "stop") await dvd.stop();
    else if (!dvd.busy()) {
      const media = dvd.selection()?.media,
        index = (media?.chapter ?? 0) + (action === "next" ? 1 : -1);
      if (media && index >= 0 && index < media.chapters)
        await dvd.control({ kind: "chapter", index });
    }
    return;
  }
  if (albumVideo?.current()) {
    if (action === "mute") albumVideo.mute();
    else if (albumVideo.current()?.queued) await player.action(action);
    else if (action === "stop") albumVideo.stop();
    else albumVideo.step(action === "next" ? 1 : -1);
    return;
  }
  const media = podcast.episode() ? podcast : radio.station() ? radio : undefined;
  if (media) {
    if (action === "mute") media.mute();
    else if (action === "stop") media.stop();
    else if (media === radio && player.radioQueueActive() && !player.busy())
      await player.action(action);
    return;
  }
  if (player.busy()) return;
  if (action === "mute") await player.toggleMute();
  else if (action === "stop") {
    if (canStopPlayback(player.state().status)) await player.action(action);
  } else {
    if (!player.canStep(action === "next" ? 1 : -1)) return false;
    await player.action(action);
  }
}

type ToggleAudio = {
  dvd?: Dvd;
  albumVideo?: Pick<Video, "current" | "status" | "pause" | "resume" | "toggle">;
  player: Pick<
    ReturnType<typeof createPlayback>,
    "busy" | "state" | "queue" | "action" | "togglePlayback" | "startReference"
  >;
  radio: Pick<ReturnType<typeof createRadioPlayback>, "station" | "status" | "pause" | "resume">;
  podcast: Pick<
    ReturnType<typeof createPodcastPlayback>,
    "episode" | "status" | "pause" | "resume"
  >;
};
/** Prepared-list priority is independent of the visible page's contextual Play target. */
export async function toggleAudioShortcut(
  audio: ToggleAudio,
  reference: string,
  system?: { intent: "toggle" | "play" | "pause" },
) {
  const dvd = audio.dvd;
  if (dvd?.active()) {
    if (dvd.busy()) return;
    if (system?.intent === "pause") {
      if (dvd.playing()) await dvd.pause();
    } else if (system?.intent === "play") {
      if (!dvd.playing()) await dvd.resume();
    } else if (dvd.playing()) await dvd.pause();
    else await dvd.resume();
    return;
  }
  const albumVideo = audio.albumVideo;
  if (albumVideo?.current()) {
    if (system?.intent === "pause") albumVideo.pause();
    else if (system?.intent === "play") {
      if (albumVideo.status() !== "playing") albumVideo.resume();
    } else albumVideo.toggle();
    return;
  }
  const player = audio.player;
  const keyboardTransport =
    !system && player.queue().length > 0
      ? "catalog"
      : footerTransport({
          podcast: !!audio.podcast.episode(),
          radio: !!audio.radio.station(),
        });
  const media =
    keyboardTransport === "podcast"
      ? audio.podcast
      : keyboardTransport === "radio"
        ? audio.radio
        : undefined;
  const status = media?.status() ?? player.state().status,
    toggle = playbackToggleAction(status);
  if (
    (system?.intent === "play" && toggle === "pause") ||
    (system?.intent === "pause" && toggle !== "pause")
  )
    return;
  if (media) {
    if (system?.intent === "pause" || media.status() === "playing") media.pause();
    else if (media.status() !== "connecting") await media.resume();
    return;
  }
  if (player.busy()) return;
  if (player.queue().length) {
    await player.togglePlayback();
    return;
  }
  if (toggle !== "start") await player.action(toggle);
  else if (reference) await player.startReference(reference);
}
