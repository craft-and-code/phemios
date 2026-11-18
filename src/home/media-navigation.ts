import type { HomeMediaItem } from "../components/home-dashboard/types";
import { referenceSource, type SourceId } from "../library/sources";

/** Home opens media through the shell so detail Back retains the originating history entry. */
export function openHomeMedia(
  item: HomeMediaItem,
  source: SourceId,
  onNavigate: (hash: string) => void,
  onGenre?: (genre: string) => void,
) {
  if (item.kind === "genre") {
    if (onGenre) onGenre(item.title);
    else onNavigate("#/genres");
    return;
  }
  if (item.kind === "radio" || item.kind === "podcast") {
    onNavigate(item.kind === "radio" ? "#/radio" : "#/podcasts");
    return;
  }
  if (
    item.kind &&
    ["album", "track", "artist"].includes(item.kind) &&
    referenceSource(item.id) === source
  )
    onNavigate(`#/${item.kind}/${encodeURIComponent(item.id)}`);
}
