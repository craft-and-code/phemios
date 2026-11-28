import { For, Show } from "solid-js";
import type { DvdCommand, DvdMedia } from "../dvd/model";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import { t } from "../i18n";
import "./DvdContent.css";
/** DVD presentation shared by the native view and component explorer. */
export function DvdContent(props: {
  media: DvdMedia | undefined;
  busy: boolean;
  error: string;
  onResume: () => unknown;
  onPause: () => unknown;
  onStop: () => unknown;
  onCommand: (command: DvdCommand) => unknown;
}) {
  const rows = (count: number, label: string) =>
    Array.from({ length: count }, (_, index) => ({
      value: String(index),
      label: `${label} ${index + 1}`,
    }));
  const command = (value: DvdCommand) => {
    if (!props.busy) void props.onCommand(value);
  };
  return (
    <section class="dvd-content">
      <Feedback error persistent message={props.error} />
      <Show
        when={props.media}
        fallback={
          <p class="muted">
            {t(
              "Insérez un DVD vidéo, ouvrez une image ISO ou sélectionnez un dossier VIDEO_TS. Les menus s’affichent dans une fenêtre vidéo de Phémios.",
            )}
          </p>
        }
      >
        {(media) => (
          <>
            <h2>{media().name}</h2>
            <p class="muted">
              <Show
                when={media().audioFormat}
                fallback={t("DVD : audio natif en attente · DSP 64 bits.")}
              >
                {(format) => (
                  <>
                    {(format().sampleRate / 1000).toLocaleString()} kHz ·{" "}
                    {format().channelMask.toString(2).split("1").length - 1} {t("canaux")} ·{" "}
                    {t("PCM 64 bits · DSP 64 bits")}
                  </>
                )}
              </Show>
            </p>
            <div class="dvd-actions" role="group" aria-label={t("Lecture DVD")}>
              <ActionButton
                icon={media().status === "playing" ? "pause" : "play"}
                busy={props.busy}
                disabled={media().status === "connecting"}
                onClick={() =>
                  void (media().status === "playing" ? props.onPause() : props.onResume())
                }
              >
                {media().status === "playing" ? t("Mettre en pause") : t("Lecture")}
              </ActionButton>
              <ActionButton icon="stop" disabled={props.busy} onClick={() => void props.onStop()}>
                {t("Arrêter")}
              </ActionButton>
              <ActionButton
                icon="list"
                disabled={props.busy}
                onClick={() => command({ kind: "menu" })}
              >
                {t("Menu du DVD")}
              </ActionButton>
            </div>
            <div class="dvd-selectors">
              <Show when={media().titles > 1}>
                <ChoiceSelect
                  label={t("Titre DVD")}
                  value={String(media().title)}
                  options={rows(media().titles, t("Titre")).map((row, index) => ({
                    ...row,
                    label: index === 0 ? t("Menu du DVD") : `${t("Titre")} ${index}`,
                  }))}
                  disabled={props.busy}
                  onChange={(value) => command({ kind: "title", index: Number(value) })}
                />
              </Show>
              <Show when={media().chapters > 0}>
                <ChoiceSelect
                  label={t("Chapitre")}
                  value={String(media().chapter)}
                  options={rows(media().chapters, t("Chapitre"))}
                  disabled={props.busy}
                  onChange={(value) => command({ kind: "chapter", index: Number(value) })}
                />
              </Show>
              <Show when={media().audios.length > 0}>
                <ChoiceSelect
                  label={t("Piste audio")}
                  value={String(media().audio)}
                  options={media().audios.map((c) => ({ value: String(c.id), label: c.label }))}
                  disabled={props.busy}
                  onChange={(value) => command({ kind: "audio", id: Number(value) })}
                />
              </Show>
              <Show when={media().subtitles.length > 0}>
                <ChoiceSelect
                  label={t("Sous-titres")}
                  value={String(media().subtitle)}
                  options={media().subtitles.map((c) => ({ value: String(c.id), label: c.label }))}
                  disabled={props.busy}
                  onChange={(value) => command({ kind: "subtitle", id: Number(value) })}
                />
              </Show>
            </div>
            <div
              class="dvd-navigation"
              role="group"
              aria-label={t("Navigation dans les menus DVD")}
            >
              <For
                each={[
                  { direction: 1, icon: "up", label: t("Haut") },
                  { direction: 3, icon: "back", label: t("Gauche") },
                  { direction: 0, icon: "check", label: t("Valider") },
                  { direction: 4, icon: "forward", label: t("Droite") },
                  { direction: 2, icon: "chevron-down", label: t("Bas") },
                  { direction: 5, icon: "list", label: t("Menu contextuel") },
                ]}
              >
                {(item) => (
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={item.label}
                    title={item.label}
                    disabled={props.busy}
                    onClick={() => command({ kind: "navigate", direction: item.direction })}
                  >
                    <Icon name={item.icon} />
                  </button>
                )}
              </For>
            </div>
            <p class="muted">
              {t(
                "Utilisez les boutons de navigation ou cliquez directement dans les menus de la fenêtre vidéo.",
              )}
            </p>
          </>
        )}
      </Show>
    </section>
  );
}
