import { Show } from "solid-js";
import { ChoiceChips } from "./ChoiceChips";
import { t } from "../i18n";
import type { Station } from "../radio/directory";
import { stationsByStream, streamChoices, type StreamFilters } from "../radio/stream-filters";

/** Both controls describe the current directory page, with counts scoped by the other control. */
export function RadioStreamChips(props: {
  stations: readonly Station[];
  filters: StreamFilters;
  onSelect: (filters: StreamFilters) => void;
}) {
  const matchingRates = () =>
    stationsByStream(
      props.stations,
      props.filters.bitrate ? { bitrate: props.filters.bitrate } : {},
    );
  const matchingFormats = () =>
    stationsByStream(props.stations, props.filters.format ? { format: props.filters.format } : {});
  const formats = () => streamChoices(matchingRates(), "format");
  const rates = () => streamChoices(matchingFormats(), "bitrate");
  const showFormats = () => streamChoices(props.stations, "format").length > 1;
  const showRates = () => streamChoices(props.stations, "bitrate").length > 1;
  return (
    <Show when={showFormats() || showRates()}>
      <div class="radio-stream-filters">
        <Show when={showFormats()}>
          <div class="radio-stream-filter">
            <span>{t("Format du flux")}</span>
            <ChoiceChips
              label={t("Format du flux")}
              allLabel={t("Tous · {0}", matchingRates().length)}
              choices={formats().map(([id, count]) => ({ id, label: `${id} · ${count}` }))}
              selected={props.filters.format ? [props.filters.format] : []}
              showSingleChoice
              onSelect={(value) =>
                props.onSelect({
                  ...(props.filters.bitrate ? { bitrate: props.filters.bitrate } : {}),
                  ...(value ? { format: value } : {}),
                })
              }
            />
          </div>
        </Show>
        <Show when={showRates()}>
          <div class="radio-stream-filter">
            <span>{t("Débit du flux")}</span>
            <ChoiceChips
              label={t("Débit du flux")}
              allLabel={t("Tous · {0}", matchingFormats().length)}
              choices={rates().map(([id, count]) => ({
                id,
                label: `${t("{0} kbit/s", id)} · ${count}`,
              }))}
              selected={props.filters.bitrate ? [props.filters.bitrate] : []}
              showSingleChoice
              onSelect={(value) =>
                props.onSelect({
                  ...(props.filters.format ? { format: props.filters.format } : {}),
                  ...(value ? { bitrate: value } : {}),
                })
              }
            />
          </div>
        </Show>
      </div>
    </Show>
  );
}
