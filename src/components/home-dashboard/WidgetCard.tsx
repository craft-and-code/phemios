import { IconButton } from "../../../packages/ui/IconButton";
import { SleepTimerControl } from "./SleepTimerControl";
import { createUniqueId, Show } from "solid-js";
import { Icon } from "../Icon";
import type { createListDrag } from "../list-drag";
import { t } from "../../i18n";
import type { HomeDashboardProps, HomeWidgetId } from "./types";
import { homeWidgets } from "./widgets";
import { WidgetContent, WidgetLimit } from "./WidgetContent";
/** All cards share discoverable pointer/keyboard grips and visibility controls. */
export function WidgetCard(props: {
  id: HomeWidgetId;
  host: HomeDashboardProps;
  editing: boolean;
  hidden: boolean;
  drag: ReturnType<typeof createListDrag>;
  hint: string;
  onMove: (direction: -1 | 1) => void;
  onEdge: (edge: "first" | "last") => void;
  onToggleVisibility: () => void;
}) {
  const heading = createUniqueId(),
    definition = () => homeWidgets.find((row) => row.id === props.id)!;
  return (
    <li
      class={`home-widget home-widget-${props.id}`}
      data-home-widget={props.id}
      classList={{
        "home-widget-hidden": props.hidden,
        "home-widget-dragged": props.drag.dragged() === props.id,
      }}
    >
      <section aria-labelledby={heading}>
        <header class="home-widget-header">
          <h2 id={heading}>
            <Icon name={definition().icon} />
            <Show
              when={props.id === "profile" && props.host.account && !props.host.account.connected}
              fallback={t(definition().title)}
            >
              <button
                type="button"
                class="home-account-connect"
                aria-haspopup="dialog"
                disabled={props.host.account?.busy}
                onClick={() => props.host.account?.onConnect()}
              >
                {t("Connexion")}
              </button>
            </Show>
          </h2>
          <div class="home-widget-header-actions">
            <Show when={!props.hidden}>
              <WidgetLimit id={props.id} host={props.host} />
              <Show when={props.id === "profile" && props.host.account?.connected}>
                <IconButton
                  type="button"
                  class="icon-button quiet"
                  label={t("Se déconnecter")}
                  disabled={props.host.account?.busy}
                  onClick={() => props.host.account?.onDisconnect()}
                  icon={<Icon name="disconnect" />}
                />
              </Show>
              <Show when={props.id === "clock" && props.host.onAlarmCreate}>
                <IconButton
                  type="button"
                  class="icon-button quiet home-alarm-toggle"
                  label={t("Ajouter un réveil")}
                  title={t("Ajouter un réveil")}
                  disabled={!props.host.alarms?.available}
                  onClick={props.host.onAlarmCreate}
                  icon={<Icon name="alarm" />}
                />
              </Show>
              <Show when={props.id === "clock" && props.host.sleepTimer}>
                {(timer) => <SleepTimerControl timer={timer()} identity={props.host.identity} />}
              </Show>
            </Show>
            <Show when={props.editing}>
              <div class="home-widget-move-actions">
                <IconButton
                  type="button"
                  class="icon-button quiet home-widget-visibility"
                  label={
                    props.hidden
                      ? t("Afficher {0}", t(definition().title))
                      : t("Masquer {0}", t(definition().title))
                  }
                  title={
                    props.hidden
                      ? t("Afficher {0}", t(definition().title))
                      : t("Masquer {0}", t(definition().title))
                  }
                  aria-pressed={!props.hidden}
                  disabled={props.host.busy}
                  onClick={props.onToggleVisibility}
                  icon={<Icon name={props.hidden ? "eye-off" : "eye"} />}
                />
                <IconButton
                  type="button"
                  class="icon-button quiet home-widget-grip"
                  label={t("Déplacer {0}", t(definition().title))}
                  title={t("Glisser pour déplacer · flèches haut/bas au clavier")}
                  aria-describedby={props.hint}
                  disabled={props.host.busy}
                  onPointerDown={(event) => props.drag.pointerDown(event, props.id)}
                  onPointerMove={props.drag.pointerMove}
                  onPointerUp={props.drag.pointerUp}
                  onPointerCancel={props.drag.cancel}
                  onLostPointerCapture={props.drag.cancel}
                  onKeyDown={(event) => {
                    if (
                      ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "Home", "End"].includes(
                        event.key,
                      )
                    ) {
                      event.preventDefault();
                      if (!props.host.busy) {
                        if (event.key === "Home" || event.key === "End")
                          props.onEdge(event.key === "Home" ? "first" : "last");
                        else
                          props.onMove(
                            event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1,
                          );
                      }
                    }
                  }}
                  icon={<Icon name="grip" />}
                />
              </div>
            </Show>
          </div>
        </header>
        <div class="home-widget-content">
          <Show when={!props.hidden} fallback={<p class="home-empty">{t("Widget masqué")}</p>}>
            <WidgetContent id={props.id} host={props.host} />
          </Show>
        </div>
      </section>
    </li>
  );
}
