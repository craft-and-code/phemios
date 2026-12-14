import { For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { workshopTrackLimit, type WorkshopIdea } from "../library/collection-workshop";
import type { CatalogTrack } from "../library/track-page";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { EmptyState } from "./EmptyState";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import { WorkshopKeptTracks } from "./WorkshopKeptTracks";
import "./CollectionWorkshop.css";

export interface CollectionWorkshopViewProps {
  idea: WorkshopIdea;
  onIdea: (idea: WorkshopIdea) => void;
  genre: string;
  onGenre: (genre: string) => void;
  genreNames: readonly string[];
  genreError: string;
  genresBusy: boolean;
  onRetryGenres: () => void;
  decade: string;
  onDecade: (decade: string) => void;
  decades: readonly string[];
  target: number;
  onTarget: (count: number) => void;
  displayed: readonly CatalogTrack[];
  kept: ReadonlyMap<string, CatalogTrack>;
  total: number | undefined;
  busy: boolean;
  canRedraw: boolean;
  error: string;
  selectionError?: string;
  status: string;
  onRetry: () => void;
  onRedraw: () => void;
  onToggle: (track: CatalogTrack) => void;
  onMove: (track: string, before?: string) => void;
  canKeep?: (track: CatalogTrack) => boolean;
  onRandom: () => void;
  artwork: (track: CatalogTrack) => JSX.Element;
  canPlay: (track: CatalogTrack) => boolean;
  onPlay: (track: CatalogTrack) => void;
  onCreate: () => void;
}

/** Full-page track selection. The owner-bound workspace supplies the catalogue and writes. */
export function CollectionWorkshopView(props: CollectionWorkshopViewProps) {
  const filters = ["all", "favourites", "unplayed"] as const;
  const trackFilterLabel = (filter: WorkshopIdea) =>
    filter === "all"
      ? t("Toutes les pistes")
      : filter === "favourites"
        ? t("Coups de cœur")
        : t("Jamais écoutés");
  const nextFilter = () => filters[(filters.indexOf(props.idea) + 1) % filters.length]!;
  const unselected = () => props.displayed.filter((track) => !props.kept.has(track.reference));
  const available = () => unselected().filter((track) => props.canKeep?.(track) !== false).length;
  const room = () => props.kept.size < props.target;
  const hint = () => {
    if (props.total === undefined) return "";
    if (!room())
      return props.kept.size === props.target
        ? t("Nombre de pistes visé atteint.")
        : t("La collection dépasse le nombre visé.");
    if (available() >= 2)
      return t("Une piste parmi les {0} suggestions encore disponibles.", available());
    if (!available() && unselected().length)
      return props.selectionError
        ? ""
        : t("La sélection est trop longue pour être figée en une fois.");
    if (props.canRedraw) return t("Relancez la pioche pour avoir plusieurs choix.");
    if (available() === 1) return t("Vous pouvez garder directement la dernière piste.");
    return t("Élargissez les critères pour trouver d’autres pistes.");
  };
  return (
    <div class="collection-workshop">
      <div class="workshop-ideas">
        <div class="workshop-filter-row">
          <div class="workshop-filter">
            <span>{t("Pistes")}</span>
            <ActionButton
              icon="repeat"
              aria-label={t("Filtre des pistes : {0}", trackFilterLabel(props.idea))}
              title={t("Passer à : {0}", trackFilterLabel(nextFilter()))}
              onClick={() => props.onIdea(nextFilter())}
            >
              {trackFilterLabel(props.idea)}
            </ActionButton>
          </div>
          <div class="workshop-filter">
            <span>{t("Genre")}</span>
            <ChoiceSelect
              label={t("Genre")}
              value={props.genre}
              onChange={props.onGenre}
              options={[
                { value: "", label: t("Tous les genres") },
                ...props.genreNames.map((name) => ({ value: name, label: name })),
              ]}
              filter={{ label: t("Rechercher un genre"), empty: t("Aucun genre trouvé.") }}
            />
          </div>
          <div class="workshop-filter">
            <span>{t("Période")}</span>
            <ChoiceSelect
              label={t("Période")}
              value={props.decade}
              onChange={props.onDecade}
              options={[
                { value: "", label: t("Toutes les années") },
                ...props.decades.map((year) => ({ value: year, label: t("Années {0}", year) })),
              ]}
            />
          </div>
        </div>
        <Show when={props.genreError}>
          <div class="workshop-filter-row">
            <Feedback persistent inline error message={props.genreError} />
            <ActionButton type="button" busy={props.genresBusy} onClick={props.onRetryGenres}>
              {t("Recharger les genres")}
            </ActionButton>
          </div>
        </Show>
      </div>

      <aside class="workshop-selection">
        <section class="workshop-budget" aria-labelledby="workshop-budget-title">
          <h2 id="workshop-budget-title">{t("Ma collection")}</h2>
          <label class="workshop-target">
            {t("Nombre de pistes visé")}
            <input
              type="number"
              min="1"
              max={workshopTrackLimit}
              step="1"
              value={props.target}
              onInput={(event) => {
                const input = event.currentTarget;
                if (input.validity.valid && Number.isInteger(input.valueAsNumber))
                  props.onTarget(input.valueAsNumber);
              }}
              onChange={(event) => {
                event.currentTarget.value = String(props.target);
              }}
            />
          </label>
          <div class="workshop-progress">
            <span aria-live="polite">
              {t("{0} / {1} pistes gardées", props.kept.size, props.target)}
            </span>
            <progress
              aria-label={t("Pistes gardées")}
              max={props.target}
              value={Math.min(props.target, props.kept.size)}
            />
          </div>
          <ActionButton
            type="button"
            icon="shuffle"
            onClick={props.onRandom}
            disabled={!room() || available() < 2 || props.busy}
          >
            {t("En garder une au hasard")}
          </ActionButton>
          <Show when={hint()}>
            <p class="workshop-hint">{hint()}</p>
          </Show>
          <Feedback persistent error message={props.selectionError ?? ""} />
          <span class="workshop-status" role="status">
            {props.busy ? t("Chargement…") : props.status}
          </span>
        </section>

        <section class="workshop-kept" aria-label={t("Pistes gardées")}>
          <Show when={props.kept.size > 0}>
            <WorkshopKeptTracks
              kept={props.kept}
              busy={props.busy}
              onMove={props.onMove}
              onRemove={props.onToggle}
            />
          </Show>
          <ActionButton
            class="primary"
            type="button"
            icon="plus"
            disabled={!props.kept.size}
            onClick={props.onCreate}
          >
            {t("Créer la collection")}
          </ActionButton>
        </section>
      </aside>

      <section class="workshop-draw" aria-labelledby="workshop-draw-title">
        <div class="workshop-draw-header">
          <div>
            <h2 id="workshop-draw-title">{t("La pioche")}</h2>
            <Show when={props.total !== undefined && props.total > 0}>
              <p>{t("{0} propositions parmi {1} pistes", props.displayed.length, props.total)}</p>
            </Show>
          </div>
          <ActionButton
            type="button"
            icon="refresh"
            onClick={props.onRedraw}
            busy={props.busy}
            disabled={!props.canRedraw}
          >
            {t("Piocher à nouveau")}
          </ActionButton>
        </div>
        <Show when={props.error}>
          <div class="workshop-draw-header">
            <Feedback persistent inline error message={props.error} />
            <ActionButton type="button" disabled={props.busy} onClick={props.onRetry}>
              {t("Réessayer")}
            </ActionButton>
          </div>
        </Show>
        <Show
          when={props.total !== undefined && !props.displayed.length && !props.busy && !props.error}
        >
          <EmptyState icon="disc">
            {props.total === 0
              ? t("Aucune piste pour cette envie.")
              : t("Aucune nouvelle suggestion pour cette envie.")}
          </EmptyState>
        </Show>
        <ul class="workshop-records" aria-busy={props.busy}>
          <For each={props.displayed}>
            {(track) => {
              const selected = () => props.kept.has(track.reference);
              return (
                <li class="workshop-record" classList={{ "workshop-record-kept": selected() }}>
                  <div class="workshop-cover">
                    <Show when={props.artwork(track)} fallback={<Icon name="disc" />}>
                      {(artwork) => artwork()}
                    </Show>
                  </div>
                  <div class="workshop-track-copy">
                    <h3>{track.title}</h3>
                    <Show when={track.album_title}>
                      <p>{track.album_title}</p>
                    </Show>
                  </div>
                  <div class="workshop-track-actions">
                    <ActionButton
                      type="button"
                      icon={selected() ? "check" : "plus"}
                      aria-pressed={selected()}
                      disabled={!selected() && !room()}
                      aria-label={t("Garder {0}", track.title)}
                      onClick={() => props.onToggle(track)}
                    >
                      {selected() ? t("Gardée") : t("Garder")}
                    </ActionButton>
                    <button
                      class="icon-button workshop-track-play"
                      type="button"
                      disabled={!props.canPlay(track)}
                      aria-label={t("Écouter {0}", track.title)}
                      onClick={() => props.onPlay(track)}
                    >
                      <Icon name="play" />
                    </button>
                  </div>
                </li>
              );
            }}
          </For>
        </ul>
      </section>
    </div>
  );
}
