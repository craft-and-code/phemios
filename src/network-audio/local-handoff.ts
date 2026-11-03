import type { createPlayback } from "../library/playback";

/** Confirm local transport suspension or shutdown before admitting another audio source. */
export async function prepareNetworkPlayback(
  player: Pick<ReturnType<typeof createPlayback>, "busy" | "state" | "action">,
  failure: string,
  mode: "stop" | "pause" = "stop",
): Promise<void> {
  // A pending native start can still expose the previous idle snapshot.
  if (player.busy()) throw new Error(failure);
  const audible = () => ["playing", "connecting"].includes(player.state().status);
  if (audible() || (mode === "stop" && player.state().status === "paused")) {
    await player.action(mode);
    if (audible() || (mode === "stop" && player.state().status === "paused"))
      throw new Error(failure);
  }
}
