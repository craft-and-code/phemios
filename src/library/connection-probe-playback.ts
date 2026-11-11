import type { createPlayback } from "./playback";
import type { createRadioPlayback } from "../radio/playback";
import type { createPodcastPlayback } from "../podcasts/playback";
import { waitForPlaybackPause } from "./playback-close";
import { t } from "../i18n";
export interface ProbePlaybackLease {
  current: () => boolean;
  resume: () => Promise<unknown>;
}
/** Pause the active voice through its existing controls. The lease never resumes a newer user choice. */
export async function pauseForConnectionProbe(options: {
  player: Pick<
    ReturnType<typeof createPlayback>,
    "state" | "busy" | "action" | "transportRevision" | "seeking" | "device" | "policy"
  > & {
    nativeState: ReturnType<typeof createPlayback>["state"];
  };
  radio: Pick<
    ReturnType<typeof createRadioPlayback>,
    "status" | "pause" | "resume" | "sleepIdentity"
  >;
  podcast: Pick<
    ReturnType<typeof createPodcastPlayback>,
    "status" | "pause" | "resume" | "sleepIdentity"
  >;
  networkAudio: { active: () => boolean };
}): Promise<ProbePlaybackLease | undefined> {
  const { player, radio, podcast, networkAudio } = options;
  const audible = (status: string) => ["playing", "connecting"].includes(status);
  if (networkAudio.active())
    throw Error(
      t(
        "Arrêtez la lecture sur le lecteur réseau avant de tester la connexion : sa pause n’est pas disponible.",
      ),
    );
  if (
    player.busy() ||
    player.seeking() ||
    [player.state().status, radio.status(), podcast.status()].includes("connecting")
  )
    throw Error(t("Attendez la fin de l’opération audio avant de tester la connexion."));
  const otherMediaIdle = () =>
    !audible(radio.status()) && !audible(podcast.status()) && !networkAudio.active();
  for (const [media, other] of [
    [radio, podcast],
    [podcast, radio],
  ] as const) {
    if (media.status() !== "playing") continue;
    if (audible(other.status()) || audible(player.nativeState().status))
      throw Error(
        t("Plusieurs lectures sont actives. Mettez-les en pause avant de tester la connexion."),
      );
    media.pause();
    const identity = media.sleepIdentity();
    return {
      current: () =>
        media.sleepIdentity() === identity &&
        media.status() === "paused" &&
        !audible(other.status()) &&
        !audible(player.nativeState().status) &&
        !networkAudio.active(),
      resume: async () => {
        await media.resume();
      },
    };
  }
  if (player.state().status !== "playing") return;
  let requestedRevision = player.transportRevision();
  try {
    await waitForPlaybackPause({
      busy: player.busy,
      status: () => player.state().status,
      pause: async () => {
        if (!(await player.action("pause"))) throw Error("Pause refused");
        requestedRevision = player.transportRevision();
      },
      refresh: async () => {
        // The existing player poll supplies the acknowledgement; never start a second one.
        if (player.transportRevision() !== requestedRevision) throw Error("Playback changed");
      },
    });
    if (player.state().status !== "paused" || player.transportRevision() !== requestedRevision)
      throw Error("Pause unconfirmed");
  } catch {
    throw Error(t("La pause avant le test n’a pas pu être confirmée. Aucun test n’a été envoyé."));
  }
  const paused = player.state(),
    revision = player.transportRevision(),
    device = player.device(),
    policy = player.policy();
  return {
    current: () =>
      otherMediaIdle() &&
      !player.busy() &&
      !player.seeking() &&
      player.transportRevision() === revision &&
      player.device() === device &&
      player.policy() === policy &&
      player.state().status === "paused" &&
      player.state().queue_id === paused.queue_id &&
      player.state().reference === paused.reference &&
      player.state().index === paused.index &&
      player.state().seek_id === paused.seek_id &&
      player.state().position_ms === paused.position_ms,
    resume: async () => {
      if (!(await player.action("resume")))
        throw Error(
          t("La reprise après le test n’a pas pu être confirmée. Utilisez le bouton Play."),
        );
    },
  };
}
