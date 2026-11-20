import { createUniqueId, For, onCleanup, onMount, Show, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { locale, t } from "../i18n";
import { trackDuration } from "../library/detail-format";
import { albumFormatLabel } from "../library/album-format";
import type { EditionComparison, EditionPair } from "../library/edition-comparison";
import type { PreferredEdition } from "../library/preferred-edition";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import "./EditionComparison.css";

const columns = [0, 1] as const;
type Column = (typeof columns)[number];
type Edition = PreferredEdition["items"][number];
type Track = NonNullable<EditionComparison["rows"][number][number]>;

function TrackCell(props: { track: Track | null }) {
  return (
    <td classList={{ "edition-unmatched": !props.track }}>
      <Show when={props.track} fallback={<span>{t("Aucune piste alignée")}</span>}>
        {(track) => (
          <div class="edition-track">
            <small>
              {track().disc_no ? track().disc_no + " · " : ""}
              {track().track_no || track().album_position}
            </small>
            <span>{track().title}</span>
            <small>{track().duration_ms === null ? "—" : trackDuration(track().duration_ms)}</small>
          </div>
        )}
      </Show>
    </td>
  );
}

export function EditionComparisonDialog(props: {
  selected: EditionPair<Edition>;
  options: readonly { value: string; label: string }[];
  preferred: string | null;
  disabled: boolean;
  error: string;
  loading: boolean;
  result: EditionComparison | undefined;
  artwork: (reference: string) => JSX.Element;
  eac: (side: Column) => string;
  onSelect: (side: Column, reference: string) => void;
  onPrefer: (reference: string) => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  let dialog!: HTMLDialogElement;
  let close!: HTMLButtonElement;
  const title = createUniqueId();
  let opener: HTMLElement | undefined;
  onMount(() => {
    if (document.activeElement instanceof HTMLElement) opener = document.activeElement;
    dialog.showModal();
    close.focus();
  });
  onCleanup(() => {
    dialog.close();
    queueMicrotask(() => {
      if (opener?.isConnected && document.activeElement === document.body) opener.focus();
    });
  });
  const measurements = (value: number | null, unit: string) =>
    value === null
      ? t("Non mesuré")
      : value.toLocaleString(locale(), { maximumFractionDigits: 1 }) + " " + unit;
  const metricRows = (data: EditionComparison) => [
    {
      label: t("Format audio"),
      value: (side: Column) =>
        data.editions[side].formats
          .map((format) =>
            [
              albumFormatLabel([format]),
              format.channels === null
                ? ""
                : t(format.channels === 1 ? "{0} canal" : "{0} canaux", format.channels),
            ]
              .filter(Boolean)
              .join(" · "),
          )
          .join(" ; ") || t("Non renseigné"),
    },
    {
      label: t("Couverture des analyses"),
      value: (side: Column) => {
        const { current, total } = data.editions[side];
        return total ? t("{0} / {1} pistes avec une analyse à jour", current, total) : "—";
      },
    },
    {
      label: t("Loudness album"),
      value: (side: Column) => measurements(data.editions[side].loudness_lufs, "LUFS"),
    },
    {
      label: t("True Peak album"),
      value: (side: Column) => measurements(data.editions[side].true_peak_dbtp, "dBTP"),
    },
    { label: t("Rip EAC"), value: props.eac },
  ];
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="edition-comparison"
        aria-labelledby={title}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <header class="edition-comparison-heading">
          <h2 id={title}>{t("Comparer les éditions")}</h2>
          <button
            ref={(element) => {
              close = element;
            }}
            type="button"
            class="icon-button quiet icon-close"
            aria-label={t("Fermer")}
            title={t("Fermer")}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div class="edition-comparison-cards">
          <For each={columns}>
            {(side) => {
              const edition = () => props.selected[side];
              const preferred = () => props.preferred === edition().reference;
              const label = () => t(side === 0 ? "Première édition" : "Seconde édition");
              return (
                <section class="edition-comparison-card" aria-label={label()}>
                  <ChoiceSelect
                    label={label()}
                    value={edition().reference}
                    options={props.options.filter(
                      ({ value }) => value !== props.selected[side === 0 ? 1 : 0].reference,
                    )}
                    onChange={(value) => props.onSelect(side, value)}
                  />
                  <div class="edition-comparison-identity">
                    {props.artwork(edition().reference)}
                    <div>
                      <strong>{edition().title}</strong>
                      <small>
                        {[edition().date, edition().media, edition().catalog_number]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                  </div>
                  <ActionButton
                    type="button"
                    class={preferred() ? "edition-preference-selected" : ""}
                    icon={preferred() ? "check" : ""}
                    disabled={preferred() || props.disabled}
                    onClick={() => props.onPrefer(edition().reference)}
                  >
                    {preferred() ? t("Édition préférée") : t("Choisir par défaut")}
                  </ActionButton>
                </section>
              );
            }}
          </For>
        </div>
        <Feedback error persistent message={props.error} />
        <Show when={props.loading}>
          <p class="edition-comparison-loading" role="status">
            <span class="spinner" aria-hidden="true" />
            {t("Chargement de la comparaison…")}
          </p>
        </Show>
        <Show when={!props.loading && !props.result && props.error}>
          <ActionButton type="button" onClick={props.onRetry}>
            {t("Réessayer")}
          </ActionButton>
        </Show>
        <Show when={props.result}>
          {(data) => (
            <>
              <section class="edition-comparison-section">
                <h3>{t("Format et analyses")}</h3>
                <dl class="edition-comparison-metrics">
                  <For each={metricRows(data())}>
                    {(metric) => (
                      <div>
                        <dt>{metric.label}</dt>
                        <dd aria-label={t("Première édition")}>{metric.value(0)}</dd>
                        <dd aria-label={t("Seconde édition")}>{metric.value(1)}</dd>
                      </div>
                    )}
                  </For>
                </dl>
              </section>
              <section class="edition-comparison-section">
                <h3>{t("Pistes")}</h3>
                <Show when={data().rows.length} fallback={<p class="muted">{t("Aucune piste")}</p>}>
                  <table
                    class="edition-comparison-tracks"
                    aria-label={t("Comparer les éditions") + " · " + t("Pistes")}
                  >
                    <thead>
                      <tr>
                        <For each={columns}>
                          {(side) => (
                            <th scope="col">
                              {t(side === 0 ? "Première édition" : "Seconde édition")}
                            </th>
                          )}
                        </For>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={data().rows}>
                        {(row) => (
                          <tr>
                            <TrackCell track={row[0]} />
                            <TrackCell track={row[1]} />
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </Show>
              </section>
            </>
          )}
        </Show>
      </dialog>
    </Portal>
  );
}
