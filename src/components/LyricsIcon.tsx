import { t } from "../i18n";
import { Icon } from "./Icon";

export function lyricsTimingLabel(synced: boolean | undefined) {
  if (synced === undefined) return t("Synchronisation à vérifier");
  return synced ? t("Paroles synchronisées") : t("Paroles non synchronisées");
}

/** A clock, text or question mark represents timed, plain or unverified words. */
export function LyricsIcon(props: { synced?: boolean | undefined }) {
  return (
    <Icon
      name={
        props.synced === true
          ? "lyrics-timed"
          : props.synced === false
            ? "lyrics"
            : "lyrics-unknown"
      }
    />
  );
}
