import { For, Show, createUniqueId, createEffect, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../packages/ui/Button";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import { artistReportEditions, type ArtistReportEdition } from "../library/artist-report-editions";
import { artistReportPreviews } from "../library/artist-report-previews";
import { artistReportThemes } from "../library/artist-report-themes";
import { Feedback } from "./Feedback";
import "./ArtistReportDialog.css";
/** Native modal owns focus/Escape; native radio controls retain arrow-key selection. */
export function ArtistReportDialog(props: {
  open: boolean;
  edition: ArtistReportEdition;
  online: boolean;
  busy: boolean;
  error: string;
  onEdition: (edition: ArtistReportEdition) => void;
  onOnline: (value: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  let dialog!: HTMLDialogElement;
  const id = createUniqueId();
  createEffect(() => {
    if (props.open && !dialog.open) dialog.showModal();
    else if (!props.open && dialog.open) dialog.close();
  });
  onCleanup(() => dialog.close());
  const descriptions = () => ({
    print: t("Texte sur fond blanc, sans photos. Pour imprimer avec peu d’encre."),
    editorial: t("Revue éditoriale. Titres Bodoni, colonnes décalées et discographie en registre."),
    nocturne: t(
      "Affiche de concert. Titres Anton XXL, photos en grand et discographie en setlist.",
    ),
    studio: t("Journal d’art. Space Grotesk, compositions asymétriques et mur de pochettes."),
    panorama: t("Beau livre paysage. Cormorant Garamond, pages en vis-à-vis et galerie d’albums."),
  });
  return (
    <Portal>
      <dialog
        ref={(value) => {
          dialog = value;
        }}
        class="confirmation-dialog artist-report-dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onCancel={(event) => {
          event.preventDefault();
          props.onCancel();
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            props.onConfirm();
          }}
        >
          <header>
            <span class="artist-report-kicker">PHÉMIOS / {t("LES ÉDITIONS")}</span>
            <h1 id={`${id}-title`}>{t("Votre artiste, votre édition.")}</h1>
            <p id={`${id}-description`}>
              {t(
                "Choisissez une fiche à imprimer ou une édition magazine illustrée, avec couverture et mises en page variées.",
              )}
            </p>
          </header>
          <div class="artist-report-scroll">
            <fieldset disabled={props.busy} aria-busy={props.busy || undefined}>
              <legend class="sr-only">{t("Édition du PDF")}</legend>
              <div class="artist-report-editions">
                <For each={artistReportEditions}>
                  {(edition) => (
                    <label
                      class={`artist-report-option edition-${edition}`}
                      for={`${id}-${edition}`}
                    >
                      <input
                        id={`${id}-${edition}`}
                        type="radio"
                        name={`${id}-edition`}
                        value={edition}
                        checked={props.edition === edition}
                        autofocus={props.edition === edition}
                        onChange={() => props.onEdition(edition)}
                      />
                      <span class="artist-report-preview" aria-hidden="true">
                        <Show
                          when={edition !== "print"}
                          fallback={
                            <span class="preview-sheet">
                              <b>PHÉMIOS</b>
                              <i />
                              <strong>Aa</strong>
                              <em />
                            </span>
                          }
                        >
                          <img
                            class="report-preview-cover"
                            src={
                              artistReportPreviews[edition as Exclude<ArtistReportEdition, "print">]
                                .cover
                            }
                            alt=""
                            loading="lazy"
                          />
                          <img
                            class="report-preview-inside"
                            src={
                              artistReportPreviews[edition as Exclude<ArtistReportEdition, "print">]
                                .inside
                            }
                            alt=""
                            loading="lazy"
                          />
                        </Show>
                      </span>
                      <span class="artist-report-option-title">
                        {edition === "print"
                          ? t("Impression économique")
                          : t(artistReportThemes[edition].name)}
                      </span>
                      <span class="artist-report-option-description">
                        {descriptions()[edition]}
                      </span>
                    </label>
                  )}
                </For>
              </div>
            </fieldset>
            <p class="artist-report-preview-note">{t("Aperçus illustratifs des modèles.")}</p>
            <Show when={props.edition !== "print"}>
              <div class="artist-report-online">
                <CheckboxRow
                  checked={props.online}
                  disabled={props.busy}
                  onChange={(event) => props.onOnline(event.currentTarget.checked)}
                >
                  {t("Rechercher des photos et des pochettes en ligne")}
                </CheckboxRow>
                <p>
                  {t(
                    "Photos variées pour le magazine et pochettes des albums manquants. Les sources sont indiquées dans le document.",
                  )}
                </p>
              </div>
            </Show>
            <Feedback error persistent message={props.error} />
          </div>
          <div class="confirmation-actions">
            <Show when={props.busy}>
              <progress
                class="sr-only"
                aria-label={t("Préparation des visuels et création du PDF")}
              />
            </Show>
            <Button type="button" onClick={props.onCancel}>
              {props.busy ? t("Arrêter") : t("Annuler")}
            </Button>
            <Button type="submit" tone="primary" busy={props.busy}>
              {props.busy ? t("Création du PDF…") : t("Créer le PDF")}
            </Button>
          </div>
        </form>
      </dialog>
    </Portal>
  );
}
