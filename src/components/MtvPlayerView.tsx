import { MtvVideo, type MtvVideoHost } from "./MtvVideo";
import { Show } from "solid-js";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { StickyHeader } from "./StickyHeader";
import { Icon } from "./Icon";
import { t } from "../i18n";
import { mtvPlaylist, type MtvCatalog } from "../mtv/catalog";
import "./MtvPlayerView.css";
/** Public programme selectors drive only the isolated official video player. */
export function MtvPlayerView(props: {
  catalog?: MtvCatalog | undefined;
  channel: string;
  year?: number | undefined;
  active: boolean;
  playerHost?: MtvVideoHost | undefined;
  busy: boolean;
  error?: string | undefined;
  onChannel: (value: string) => void;
  onYear: (value: number | undefined) => void;
  onStart: () => void;
  onStop: () => void;
}) {
  return (
    <section class="page mtv-page" aria-label="MTV">
      <StickyHeader class="mtv-header">
        <h1 aria-label="MTV">
          <span class="mtv-logo" aria-hidden="true" />
        </h1>
        <div class="mtv-selectors">
          <ChoiceSelect
            label={t("Programme MTV")}
            value={props.year === undefined ? props.channel : "__year"}
            options={[
              { value: "__year", label: t("Par année"), disabled: !props.catalog?.years.length },
              ...(props.catalog?.channels ?? [{ value: "1stday", label: "MTV — premier jour" }]),
            ]}
            onChange={(value) =>
              value === "__year"
                ? props.onYear(props.catalog?.years.at(-1))
                : props.onChannel(value)
            }
          />
          <ChoiceSelect
            label={t("Année MTV")}
            value={props.year ?? ""}
            disabled={!props.catalog?.years.length}
            options={[
              { value: "", label: t("Toutes les années") },
              ...(props.catalog?.years ?? []).map((year) => ({
                value: String(year),
                label: String(year),
              })),
            ]}
            onChange={(value) => props.onYear(value ? Number(value) : undefined)}
          />
          <button
            type="button"
            disabled={props.busy}
            onClick={() => (props.active ? props.onStop() : props.onStart())}
          >
            <Icon name={props.active ? "stop" : "play"} />
            {props.active ? t("Arrêter") : props.busy ? t("Préparation…") : t("Regarder")}
          </button>
        </div>
      </StickyHeader>
      <Show when={props.error}>
        <p class="error" role="alert">
          {props.error}
        </p>
      </Show>
      <Show
        when={props.active}
        fallback={
          <div class="mtv-idle">
            <Icon name="tv" />
            <p>{props.busy ? t("Préparation du lecteur…") : t("MTV est à l’arrêt.")}</p>
          </div>
        }
      >
        <Show
          when={mtvPlaylist(props.catalog, props.channel, props.year).length}
          fallback={<p role="status">{t("Chargement des programmes MTV…")}</p>}
        >
          <MtvVideo
            ids={mtvPlaylist(props.catalog, props.channel, props.year)}
            host={props.playerHost}
          />
        </Show>
      </Show>
    </section>
  );
}
