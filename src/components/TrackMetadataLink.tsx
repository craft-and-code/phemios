import type { MetadataTarget } from "../library/track-metadata-links";
import { t } from "../i18n";
/** Preserve original tag text; external source links use the existing native browser handoff. */
export function TrackMetadataLink(props: {
  target: Extract<MetadataTarget, { kind: "route" }>;
  value: string;
}) {
  return (
    <a
      class="metadata-link"
      href={props.target.href}
      target={props.target.external ? "_blank" : undefined}
      rel={props.target.external ? "noopener noreferrer" : undefined}
      title={props.target.external ? t("Ouvrir la fiche MusicBrainz") : undefined}
    >
      {props.value}
    </a>
  );
}
