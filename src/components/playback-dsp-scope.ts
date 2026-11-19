import { interfaceProfileIdentity } from "../library/account-preferences";
/** Preserve the actual owner generation, even when two profiles have identical legacy controls. */
export function createPlaybackDspScope(player: {
  dsp: () => unknown;
  profileRevision: () => number;
}) {
  let current: { owner: object; revision: number; settings: string } | undefined;
  return () => {
    const owner = interfaceProfileIdentity(),
      revision = player.profileRevision(),
      settings = JSON.stringify(player.dsp());
    if (
      !current ||
      current.owner !== owner ||
      current.revision !== revision ||
      current.settings !== settings
    )
      current = { owner, revision, settings };
    return current;
  };
}

/** Receiver queues use original files. System audio routes still carry locally processed PCM. */
export function playbackDspOutput(
  library: {
    player: {
      policy: () => string;
      device: () => string;
      isCd: () => boolean;
      nativeState: () => { status: string; device?: string; policy?: string };
    };
    networkAudio: { active: () => boolean };
    radio: { status: () => string };
    podcast: { status: () => string };
  },
  native: boolean,
) {
  const state = library.player.nativeState();
  const localTransport = ["playing", "connecting", "paused"].includes(state.status);
  // A user can start a local track while a separate queue continues on the receiver.
  if (library.networkAudio.active() && !["playing", "connecting"].includes(state.status))
    return "network";
  if (!native) return "web";
  const streamOwnsOutput = (status: string) => ["playing", "connecting", "paused"].includes(status);
  if (streamOwnsOutput(library.radio.status()) || streamOwnsOutput(library.podcast.status()))
    return "stream";
  if (library.player.isCd()) return "cd";
  const device = (localTransport ? state.device : undefined) ?? library.player.device();
  const policy = (localTransport ? state.policy : undefined) ?? library.player.policy();
  if (device === "@hqplayer" || policy === "hqplayer") return "hqplayer";
  return policy === "dsp" ? "local" : "off";
}
