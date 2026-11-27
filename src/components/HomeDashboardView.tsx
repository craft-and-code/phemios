import {
  createComputed,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  mergeProps,
  on,
  For,
  Show,
} from "solid-js";
import { Button } from "../../packages/ui/Button";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { createListDrag } from "./list-drag";
import { movesListItem } from "./list-insertion";
import { reorderHomeWidgets, stepHomeWidget } from "./home-dashboard/layout";
import { homeInsertion, type HomeInsertion } from "./home-dashboard/insertion";
import { createHomeTime } from "./home-dashboard/time";
import { SleepTimerControl } from "./home-dashboard/SleepTimerControl";
import { AlarmScheduleStatus } from "./home-dashboard/AlarmScheduleStatus";
import { WidgetCard } from "./home-dashboard/WidgetCard";
import type { HomeDashboardProps, HomeWidgetId, HomeWidgetLayout } from "./home-dashboard/types";
import { t } from "../i18n";
import "./HomeDashboardView.css";
/** Controlled personal dashboard: the host alone supplies facts and persists accepted profile/layout intents. */
export function HomeDashboardView(props: HomeDashboardProps) {
  const [editing, setEditing] = createSignal(false),
    [target, setTarget] = createSignal<HomeInsertion>();
  const hint = createUniqueId(),
    visible = createMemo(() =>
      props.layout
        .filter(
          (row) => row.visible || (row.id === "profile" && props.account?.connected === false),
        )
        .map((row) => row.id),
    ),
    rendered = createMemo(() => (editing() ? props.layout.map((row) => row.id) : visible()));
  const now = createHomeTime(
    () => props.clockNow,
    () => visible().some((id) => id === "clock" || id === "profile"),
  );
  const host = mergeProps(props, {
    get clockNow() {
      return now();
    },
  });
  let grid!: HTMLOListElement;
  // Take the visible card's position before Solid publishes a refreshed set of widgets.
  createComputed(
    on(
      () => [
        props.data,
        props.data.listenLater,
        props.data.personalSummary,
        props.calendarEvents,
        props.calendarBusy,
        props.calendarPartial,
        props.calendarError,
        props.error,
        props.message,
      ],
      () => {
        if (!grid?.isConnected || editing()) return;
        const viewport = grid.closest("main") ?? document.scrollingElement;
        if (!viewport || viewport.scrollTop <= 0) return;
        const edge =
          viewport === document.scrollingElement ? 0 : viewport.getBoundingClientRect().top;
        const card = [...grid.children].find(
          (element) => element.getBoundingClientRect().bottom > edge,
        );
        if (!card) return;
        const top = card.getBoundingClientRect().top;
        const position = viewport.scrollTop;
        const owner = props.identity;
        queueMicrotask(() => {
          if (!card.isConnected || props.identity !== owner || viewport.scrollTop !== position)
            return;
          const delta = card.getBoundingClientRect().top - top;
          if (Math.abs(delta) >= 0.5) viewport.scrollTop = position + delta;
        });
      },
      { defer: true },
    ),
  );
  createEffect(() => {
    void props.identity;
    setEditing(false);
  });
  const place = (hit: Element | null, y: number, x: number) =>
    homeInsertion(grid, rendered(), hit, x, y);
  const drag = createListDrag({
    identity: () => props.identity,
    enabled: () => editing() && !props.busy,
    contains: (key) => rendered().includes(key as HomeWidgetId),
    start: () => {},
    end: () => setTarget(undefined),
    previewClass: "home-dashboard home-drag-preview",
    over: (hit, y, x) => {
      const held = place(hit, y, x);
      setTarget(
        held && movesListItem(rendered(), drag.dragged() ?? "", held.before) ? held : undefined,
      );
    },
    drop: (key, hit, y, x) => {
      const held = place(hit, y, x);
      if (held && movesListItem(rendered(), key, held.before))
        props.onLayoutChange(reorderHomeWidgets(props.layout, key as HomeWidgetId, held.before));
    },
  });
  function focus(id: HomeWidgetId) {
    queueMicrotask(() =>
      grid
        ?.querySelector<HTMLButtonElement>(`[data-home-widget="${id}"] .home-widget-grip`)
        ?.focus({ preventScroll: true }),
    );
  }
  function reordered(next: HomeWidgetLayout[]) {
    if (props.busy || next.every((row, index) => row === props.layout[index])) return;
    props.onLayoutChange(next);
  }
  function move(id: HomeWidgetId, direction: -1 | 1) {
    reordered(stepHomeWidget(props.layout, id, direction, true));
    focus(id);
  }
  function edge(id: HomeWidgetId, to: "first" | "last") {
    if (props.busy) return;
    reordered(reorderHomeWidgets(props.layout, id, to === "first" ? rendered()[0] : undefined));
    focus(id);
  }
  function visibility(id: HomeWidgetId, value: boolean) {
    if (props.busy) return;
    const existing = props.layout.some((row) => row.id === id);
    props.onLayoutChange(
      existing
        ? props.layout.map((row) => (row.id === id ? { ...row, visible: value } : row))
        : [...props.layout, { id, visible: value }],
    );
  }
  return (
    <section class="home-dashboard" aria-label={t("Accueil")}>
      <header class="home-dashboard-heading">
        <div>
          <p class="home-eyebrow">Phémios</p>
          <h1>{t("Accueil")}</h1>
        </div>
        <div class="home-dashboard-actions">
          <div class="home-dashboard-schedules" role="group" aria-label={t("Programmations")}>
            <Show when={props.sleepTimer}>
              {(timer) => (
                <SleepTimerControl
                  timer={timer()}
                  identity={props.identity}
                  presentation="status"
                />
              )}
            </Show>
            <Show when={props.alarms}>
              <AlarmScheduleStatus host={props} />
            </Show>
          </div>
          <Show when={props.onRefresh}>
            <Button
              icon={<Icon name="refresh" />}
              busy={props.busy || props.refreshing}
              onClick={() => props.onRefresh?.()}
            >
              {t("Actualiser")}
            </Button>
          </Show>
          <Show when={props.account?.connected !== false}>
            <Button
              icon={<Icon name="settings" />}
              aria-expanded={editing()}
              aria-pressed={editing()}
              onClick={() => setEditing(!editing())}
            >
              {t("Personnaliser")}
            </Button>
          </Show>
        </div>
      </header>
      <Feedback error persistent message={props.error ?? ""} />
      <Feedback message={props.message ?? ""} />
      <Show when={editing()}>
        <p id={hint} class="home-reorder-help">
          {t(
            "Glissez les poignées pour organiser les widgets. L’œil permet de les masquer ou de les afficher.",
          )}
          <span class="sr-only">
            {t(
              "Sur une poignée : utilisez les flèches pour déplacer un widget, Début ou Fin pour changer de bord. Échap annule un glisser-déposer.",
            )}
          </span>
        </p>
      </Show>
      <Show
        when={rendered().length}
        fallback={
          <div class="home-dashboard-empty">
            <Icon name="grid" />
            <h2>{t("Votre accueil est prêt à composer")}</h2>
            <p>{t("Affichez les widgets qui vous sont utiles depuis Personnaliser.")}</p>
          </div>
        }
      >
        <div class="home-dashboard-layout">
          <ol
            class="home-dashboard-grid"
            ref={(element) => {
              grid = element;
            }}
          >
            <For each={rendered()}>
              {(id) => (
                <WidgetCard
                  id={id}
                  host={host}
                  editing={editing()}
                  hidden={!visible().includes(id)}
                  drag={drag}
                  hint={hint}
                  onMove={(direction) => move(id, direction)}
                  onEdge={(to) => edge(id, to)}
                  onToggleVisibility={() =>
                    visibility(id, !props.layout.find((row) => row.id === id)?.visible)
                  }
                />
              )}
            </For>
          </ol>
          <Show when={target()}>
            {(held) => (
              <span
                class="home-drop-guide"
                aria-hidden="true"
                style={{
                  left: `${held().guide.left}px`,
                  top: `${held().guide.top}px`,
                  width: `${held().guide.width}px`,
                  height: `${held().guide.height}px`,
                }}
              />
            )}
          </Show>
        </div>
      </Show>
    </section>
  );
}
