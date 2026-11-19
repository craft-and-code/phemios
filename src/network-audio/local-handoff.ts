import type { createPlayback } from "../library/playback";

/** Confirm local transport suspension or shutdown before admitting another audio source. */
export async function prepareNetworkPlayback(
  player: Pick<ReturnType<typeof createPlayback>, "busy" | "state" | "action">,
  failure: string,
): Promise<void> {
  // A pending native start can still expose the previous idle snapshot.
  if (player.busy()) throw new Error(failure);
  const active = () => ["playing", "connecting", "paused"].includes(player.state().status);
  if (active()) {
    await player.action("stop");
    if (active()) throw new Error(failure);
  }
}
