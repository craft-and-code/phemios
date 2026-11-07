import { For, type JSX } from "solid-js";
import { StatusBadge } from "../../packages/ui/StatusBadge";
import { albumFormatBadges, type AlbumAudioFormat } from "../library/album-format";
import { t } from "../i18n";
/** Group identical labels; the tooltip retains the underlying file characteristics. */
export function AlbumFormatBadges(props: {
  formats: readonly AlbumAudioFormat[] | undefined;
  children?: JSX.Element;
}) {
  return (
    <span class="album-format-badges">
      <For each={albumFormatBadges(props.formats)}>
        {(row) => (
          <span class="album-format-pair" title={row.detail}>
            <StatusBadge tone="muted">{row.format || t("Format inconnu")}</StatusBadge>
            {row.quality && (
              <StatusBadge
                tone={row.tone}
                title={t(
                  "Caractéristiques déclarées du fichier : {0}. La qualité du contenu nécessite une analyse.",
                  row.detail,
                )}
              >
                {row.quality}
              </StatusBadge>
            )}
          </span>
        )}
      </For>
      {props.children}
    </span>
  );
}
