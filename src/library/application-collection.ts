import { validCollectionId } from "../navigation/collection-menu";
import type { ApplicationAdmission } from "./application-controls";
import { readCollectionPlayback } from "./collection-playback";
import type { useLibrary } from "./context";
import { engineReference } from "./sources";

export function applicationCollectionId(reference: string, source: ApplicationAdmission["source"]) {
  const identity = engineReference(reference, source).slice("collection:".length);
  if (!validCollectionId(identity)) throw Error("Use an exact collection reference from search");
  return identity;
}

/** Share the collection cover's revision-checked source selection with MCP playback and append. */
export function applicationCollectionSelection(
  library: ReturnType<typeof useLibrary>,
  reference: string,
  { source, owner, current }: ApplicationAdmission,
) {
  const id = applicationCollectionId(reference, source);
  const scannedAt = library.trackSources().find((entry) => entry.source === source)?.scannedAt;
  return (playerCurrent: () => boolean) =>
    readCollectionPlayback(
      { id },
      source,
      owner,
      library.albums(),
      scannedAt,
      () => current() && playerCurrent(),
    );
}
