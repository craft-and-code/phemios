import { t } from "../i18n";
import { validatedPodcast, type Podcast } from "./feed";
/** One finite episode bookmark, independent of subscriptions and completion evidence. */
export interface PodcastResume {
  podcast: Podcast;
  position: number;
  duration: number;
}
export interface PodcastCheckpoint {
  read: (feed: string, id: string) => PodcastResume | undefined;
  write: (value: PodcastResume) => Promise<unknown>;
}
export function parsePodcastResume(raw: unknown): PodcastResume {
  const row = raw as PodcastResume;
  if (
    !row ||
    !Number.isFinite(row.position) ||
    row.position < 0 ||
    row.position > 86400 ||
    !Number.isFinite(row.duration) ||
    row.duration < 0 ||
    row.duration > 86400 ||
    (row.duration > 0 && row.position > row.duration)
  )
    throw Error(t("Position du podcast invalide."));
  const podcast = validatedPodcast(row.podcast);
  if (podcast.episodes.length !== 1) throw Error(t("Position du podcast invalide."));
  return { podcast, position: row.position, duration: row.duration };
}
