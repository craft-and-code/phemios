import { Show } from "solid-js";
import type { DvdCommand, DvdMedia } from "../dvd/model";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import { EmptyState } from "./EmptyState";
import { t } from "../i18n";
import "./DvdContent.css";
/** DVD presentation shared by the native view and component explorer. */
export function DvdContent(props: {
  media: DvdMedia | undefined;
  busy: boolean;
  error: string;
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
    <>
      <Feedback error persistent message={props.error} />
      <Show
        when={props.media}
        fallback={
          <EmptyState icon="cd">{t("Branchez un lecteur et insérez un DVD vidéo.")}</EmptyState>
        }
      >
        {(media) => (
          <section class="dvd-content">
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
                icon="list"
                disabled={props.busy || media().status === "idle"}
                onClick={() => command({ kind: "menu" })}
              >
                {t("Menu du DVD")}
              </ActionButton>
            </div>
            <div class="dvd-selectors">
              <Show when={media().titles > 1}>
                <label>
                  <span>{t("Titre DVD")}</span>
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
                </label>
              </Show>
              <Show when={media().chapters > 0}>
                <label>
                  <span>{t("Chapitre")}</span>
                  <ChoiceSelect
                    label={t("Chapitre")}
                    value={String(media().chapter)}
                    options={rows(media().chapters, t("Chapitre"))}
                    disabled={props.busy}
                    onChange={(value) => command({ kind: "chapter", index: Number(value) })}
                  />
                </label>
              </Show>
              <Show when={media().audios.length > 0}>
                <label>
                  <span>{t("Piste audio")}</span>
                  <ChoiceSelect
                    label={t("Piste audio")}
                    value={String(media().audio)}
                    options={media().audios.map((c) => ({
                      value: String(c.id),
                      label: c.id === -1 ? t("Son désactivé") : c.label,
                    }))}
                    disabled={props.busy}
                    onChange={(value) => command({ kind: "audio", id: Number(value) })}
                  />
                </label>
              </Show>
              <Show when={media().subtitles.length > 0}>
                <label>
                  <span>{t("Sous-titres")}</span>
                  <ChoiceSelect
                    label={t("Sous-titres")}
                    value={String(media().subtitle)}
                    options={media().subtitles.map((c) => ({
                      value: String(c.id),
                      label: c.id === -1 ? t("Aucun sous-titre") : c.label,
                    }))}
                    disabled={props.busy}
                    onChange={(value) => command({ kind: "subtitle", id: Number(value) })}
                  />
                </label>
              </Show>
            </div>
          </section>
        )}
      </Show>
    </>
  );
}
