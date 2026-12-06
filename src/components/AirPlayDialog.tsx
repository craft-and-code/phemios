import { Feedback } from "./Feedback";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { ReceiverDialog } from "./ReceiverDialog";
import type { AudioOutput } from "../library/playback-state";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";

/** System Settings owns discovery and pairing; only confirmed CoreAudio routes are selectable. */
export function AirPlayDialog(props: {
  systemPicker?: boolean;
  presentationOnly?: boolean;
  outputs: readonly AudioOutput[];
  device: string;
  pcm: boolean;
  busy: boolean;
  error: string;
  onChoose: (id: string) => void;
  onRefresh: () => void;
  onSettings: (pane: "sound" | "displays") => Promise<void>;
  onPresent?: (() => void) | undefined;
  onClose: () => void;
}) {
  let mounted = true;
  const [pending, setPending] = createSignal(false),
    [failure, setFailure] = createSignal("");
  onCleanup(() => {
    mounted = false;
  });
  async function settings(pane: "sound" | "displays") {
    if (pending()) return;
    setPending(true);
    setFailure("");
    try {
      await props.onSettings(pane);
      if (mounted && pane === "displays") {
        props.onPresent?.();
        props.onClose();
      }
    } catch (error) {
      if (mounted)
        setFailure(
          error instanceof Error
            ? error.message
            : t("Impossible d’ouvrir les réglages AirPlay du Mac."),
        );
    } finally {
      if (mounted) setPending(false);
    }
  }
  return (
    <ReceiverDialog title="AirPlay" onClose={props.onClose}>
      <Show when={!props.presentationOnly}>
        <section>
          <h3>{t("Diffuser le son")}</h3>
          <Show
            when={!props.systemPicker}
            fallback={
              <p>
                {t(
                  "Ouvrez le centre de contrôle, puis choisissez votre enceinte ou votre téléviseur dans les sorties AirPlay.",
                )}
              </p>
            }
          >
            <p>
              {t(
                "Dans Son → Sortie, choisissez l’enceinte ou l’Apple TV. Ce choix change aussi la sortie du Mac.",
              )}
            </p>
            <div class="airplay-actions">
              <ActionButton disabled={pending()} onClick={() => void settings("sound")}>
                {t("Ouvrir les réglages Son")}
              </ActionButton>
              <ActionButton
                icon="refresh"
                disabled={props.busy || pending()}
                onClick={props.onRefresh}
              >
                {t("Actualiser les sorties")}
              </ActionButton>
            </div>
            <Show
              when={props.pcm}
              fallback={
                <p>
                  {t(
                    "Pour envoyer le son de Phémios, choisissez le mode DSP ou Sans DSP et quittez toute sortie réseau dédiée.",
                  )}
                </p>
              }
            >
              <For each={props.outputs.filter((row) => row.airplay)}>
                {(row) => (
                  <ActionButton
                    aria-pressed={props.device === row.id || (!props.device && row.default)}
                    disabled={props.busy || pending()}
                    onClick={() => props.onChoose(row.id)}
                  >
                    {t("Utiliser {0}", row.name)}
                  </ActionButton>
                )}
              </For>
              <Show when={!props.busy && !props.outputs.some((row) => row.airplay)}>
                <p class="muted">{t("Aucune sortie AirPlay active dans CoreAudio.")}</p>
              </Show>
            </Show>
          </Show>
        </section>
      </Show>
      <Show when={props.onPresent}>
        <section>
          <h3>{t("Afficher la vue Lecture sur un téléviseur")}</h3>
          <Show
            when={props.systemPicker}
            fallback={
              <p>
                {t(
                  "Dans Moniteurs, ajoutez l’Apple TV ou le téléviseur AirPlay. Partagez la fenêtre Phémios ou choisissez la recopie d’écran. La vue Lecture passe en plein écran.",
                )}
              </p>
            }
          >
            <p>
              {t(
                "Dans le centre de contrôle, ouvrez Recopie de l’écran et choisissez le téléviseur.",
              )}
            </p>
          </Show>
          <ActionButton
            icon="airplay"
            disabled={pending()}
            onClick={() => {
              if (props.systemPicker) {
                props.onClose();
                props.onPresent?.();
              } else void settings("displays");
            }}
          >
            {t("Présenter la vue Lecture")}
          </ActionButton>
        </section>
      </Show>
      <Show when={failure() || props.error}>
        {(message) => <Feedback error title="AirPlay" message={message()} />}
      </Show>
    </ReceiverDialog>
  );
}
