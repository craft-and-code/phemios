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
