import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { parseStations, type Station } from "../radio/directory";
import { stationStreams, streamFamilyName } from "../radio/stream-variants";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
/** Explicit directory lookups keep the selected UUID and its playback controls as the authority. */
export function RadioStreams(props: {
  station: Station;
  request: (name: string, country: string, offset: number) => Promise<unknown>;
  onChoose: (station: Station) => void;
}) {
  const [choices, setChoices] = createSignal<Station[]>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [more, setMore] = createSignal(false);
  let generation = 0,
    offset = 0;
  createEffect(
    on(
      () => props.station.uuid,
      () => {
        generation++;
        if (choices()?.some((row) => row.uuid === props.station.uuid)) {
          setBusy(false);
          setError("");
          return;
        }
        offset = 0;
        setBusy(false);
        setChoices([props.station]);
        setError("");
        setMore(false);
        void load();
      },
    ),
  );
  onCleanup(() => {
    generation++;
  });
  async function load(next = false) {
    if (busy()) return;
    const selected = props.station,
      ticket = ++generation,
      page = next ? offset + 50 : 0;
    setBusy(true);
    setError("");
    try {
      const result = parseStations(
        await props.request(
          streamFamilyName(selected.name).slice(0, 256),
          selected.countryCode ?? selected.country,
          page,
        ),
      );
      if (ticket !== generation) return;
      offset = page;
      setChoices(
        stationStreams(selected, [...(next ? (choices() ?? []) : []), ...result.stations]),
      );
      setMore(result.more);
    } catch (failure) {
      if (ticket === generation)
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (ticket === generation) setBusy(false);
    }
  }
  return (
    <section class="radio-stream-choices">
      <p class="muted" role="status" hidden={!busy()}>
        {t("Recherche des flux disponibles…")}
      </p>
      <Feedback error persistent message={error()} />
      <Show when={choices()}>
        {(rows) => (
          <>
            <Show when={rows().length > 1}>
              <ChoiceSelect
                label={t("Qualité du flux")}
                value={props.station.uuid}
                disabled={busy()}
                options={rows().map((station) => ({
                  value: station.uuid,
                  label: `${station.codec || t("Format inconnu")} · ${station.bitrate ? `${station.bitrate} kbit/s` : t("Débit inconnu")}`,
                }))}
                onChange={(value) => {
                  const station = rows().find((row) => row.uuid === value);
                  if (station) props.onChoose(station);
                }}
              />
            </Show>
            <Show when={more()}>
              <ActionButton busy={busy()} onClick={() => void load(true)}>
                {t("Chercher dans les résultats suivants")}
              </ActionButton>
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
