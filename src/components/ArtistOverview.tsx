import { Show, type JSX, type ComponentProps } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { ArtistFactsCard } from "./ArtistFactsCard";
import { RelationsEntry } from "./RelationsEntry";
/** Biography and source card share one responsive introduction, above bounded discographies. */
export function ArtistOverview(
  props: ComponentProps<typeof ArtistFactsCard> & {
    children: JSX.Element;
    annotations?: JSX.Element;
    actions?: {
      reference: string;
      showImages: () => void;
      imagesAvailable: boolean;
      imagesLoading?: boolean;
    };
  },
) {
  return (
    <div class="artist-introduction">
      <div class="artist-introduction-main">
        {props.children}
        {props.annotations}
        <Show when={props.actions}>
          {(actions) => (
            <div class="artist-overview-actions">
              <ActionButton
                icon="image"
                aria-haspopup="dialog"
                busy={!!actions().imagesLoading && !actions().imagesAvailable}
                disabled={actions().imagesAvailable === false}
                title={
                  actions().imagesAvailable === false && !actions().imagesLoading
                    ? t("Aucune image disponible pour cet artiste.")
                    : undefined
                }
                onClick={actions().showImages}
              >
                {t("Voir les images du dossier")}
              </ActionButton>
              <RelationsEntry reference={actions().reference} buttonStyle />
            </div>
          )}
        </Show>
      </div>
      <ArtistFactsCard
        onExport={props.onExport}
        onCancelExport={props.onCancelExport}
        exportIdentity={props.exportIdentity}
        activity={props.activity}
        country={props.country}
        countryCode={props.countryCode}
        loadCountries={props.loadCountries}
        onCountry={props.onCountry}
      />
    </div>
  );
}
