import { For, Show } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import type { ContributionPage } from "../library/acoustid-contribution";
import "./AcoustidContribution.css";
import { ActionButton } from "./ActionButton";
import { Pagination } from "./Pagination";

/** The list a person reviews before anything is sent. Only the ticked tracks of this page leave. */
export function AcoustidContributionView(props: {
  page: ContributionPage;
  /** AcoustID was never asked about this library, so known tracks may be on the list. */
  unasked: boolean;
  /** References the person has ticked. */
  chosen: ReadonlySet<string>;
  /** Number of tracks processed out of those being sent. */
  progress?: { done: number; total: number } | undefined;
  stopping: boolean;
  onChoose: (references: string[], chosen: boolean) => void;
  onOffset: (offset: number) => void;
  onSend: () => void;
  onStop: () => void;
}) {
  const sending = () => !!props.progress;
  const count = () => props.page.items.filter((row) => props.chosen.has(row.reference)).length;
  const omitted = () =>
    [
      [props.page.sent, t("déjà envoyées")],
      [props.page.known, t("déjà connues d’AcoustID")],
      [props.page.noFingerprint, t("sans empreinte calculée")],
      [props.page.noRecording, t("sans enregistrement MusicBrainz dans les tags")],
      [props.page.sharedSource, t("dans une image de disque ou un fichier commun")],
    ].filter(([number]) => Number(number) > 0);
  return (
    <div class="acoustid-contribution">
      <Show
        when={props.page.total > 0}
        fallback={<p class="notice">{t("Aucune piste à proposer pour le moment.")}</p>}
      >
        <Show when={props.unasked}>
          <p class="notice">
            {t(
              "Cette liste peut contenir des pistes qu’AcoustID connaît déjà. Pour les écarter, lancez d’abord la recherche AcoustID dans « Enrichir la bibliothèque ».",
            )}
          </p>
        </Show>
        <CheckboxRow
          checked={props.page.items.length > 0 && count() === props.page.items.length}
          disabled={sending()}
          onChange={(event) =>
            props.onChoose(
              props.page.items.map((row) => row.reference),
              event.currentTarget.checked,
            )
          }
          labelProps={{ class: "check" }}
        >
          {t("Toutes les pistes de cette page")}
        </CheckboxRow>
        <ul class="acoustid-contribution-tracks">
          <For each={props.page.items}>
            {(row) => (
              <li>
                <CheckboxRow
                  checked={props.chosen.has(row.reference)}
                  disabled={sending()}
                  onChange={(event) => props.onChoose([row.reference], event.currentTarget.checked)}
                >
                  <strong>{row.title}</strong>
                  <small class="muted">{[row.artist, row.album].filter(Boolean).join(" · ")}</small>
                </CheckboxRow>
                <a
                  href={`https://musicbrainz.org/recording/${row.recording}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("Vérifier sur MusicBrainz")}
                </a>
                <Show when={row.conflict}>
                  {(recording) => (
                    <p class="notice">
                      {t(
                        "AcoustID reconnaît un autre enregistrement. Vérifiez le tag avant d’envoyer cette piste.",
                      )}{" "}
                      <a
                        href={`https://musicbrainz.org/recording/${recording()}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t("Voir l’autre enregistrement")}
                      </a>
                    </p>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={props.page.total > props.page.items.length}>
          <Pagination
            offset={props.page.offset}
            size={props.page.size}
            total={props.page.total}
            count={props.page.items.length}
            busy={sending()}
            onOffset={props.onOffset}
          />
        </Show>
      </Show>
      <Show when={omitted().length}>
        <p class="muted">
          {t("Pistes non proposées :")}{" "}
          {omitted()
            .map(([number, reason]) => `${number} ${reason}`)
            .join(" · ")}
        </p>
      </Show>
      <Show when={props.progress}>
        {(progress) => (
          <div role="status">
            <progress
              value={progress().done}
              max={progress().total}
              aria-label={t("Progression de l’envoi")}
            />
            <small>{t("{0} / {1} pistes traitées", progress().done, progress().total)}</small>
          </div>
        )}
      </Show>
      <Show when={props.page.total > 0}>
        <div class="enrichment-actions">
          <Show
            when={sending()}
            fallback={
              <ActionButton icon="upload" disabled={!count()} onClick={() => props.onSend()}>
                {t("Envoyer les pistes cochées ({0})", count())}
              </ActionButton>
            }
          >
            <ActionButton icon="stop" disabled={props.stopping} onClick={() => props.onStop()}>
              {props.stopping ? t("Arrêt après ce groupe…") : t("Arrêter l’envoi")}
            </ActionButton>
          </Show>
        </div>
      </Show>
    </div>
  );
}
