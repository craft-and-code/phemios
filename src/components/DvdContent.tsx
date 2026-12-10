import { Show } from "solid-js";
import type { DvdCommand, DvdMedia, DvdSource } from "../dvd/model";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import { EmptyState } from "./EmptyState";
import { t } from "../i18n";
import "./DvdContent.css";
/** DVD presentation shared by the native view and component explorer. */
export function DvdContent(props: {
  sources?: readonly DvdSource[];
  selected?: string;
  onSelect?: (id: string) => unknown;
  onPlay?: () => unknown;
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
  const source = () => props.sources?.find((row) => row.id === props.selected);
  const output = () => {
    const media = props.media;
    return media?.audioOutput?.sourceEpoch === media?.audioFormat?.epoch
      ? media?.audioOutput
      : undefined;
  };
  return (
    <>
      <Feedback error persistent message={props.error} />
      <div classList={{ "cd-workspace": !!props.sources?.length }}>
        <Show when={props.sources?.length}>
          <aside class="cd-source">
            <div class="cd-disc-art dvd-disc-art" aria-hidden="true">
              <span />
              <b>DVD</b>
            </div>
            <ChoiceSelect
              label={t("Source DVD")}
              value={props.selected ?? ""}
              options={props.sources!.map((row) => ({ value: row.id, label: row.name }))}
              disabled={props.busy}
              onChange={(value) => void props.onSelect?.(value)}
            />
            <small>{t("Lecture locale · aucun serveur requis")}</small>
          </aside>
        </Show>
        <div class="cd-details">
          <Show when={props.sources?.length}>
            <div class="cd-heading">
              <div>
                <span class="eyebrow">{t("SOURCE MUSICALE")}</span>
                <h1>
                  {source()?.kind === "iso"
                    ? t("Image ISO")
                    : source()?.kind === "folder"
                      ? "VIDEO_TS"
                      : t("DVD vidéo")}
                </h1>
              </div>
              <ActionButton
                icon={props.media?.status === "playing" ? "pause" : "play"}
                disabled={props.busy || !source()?.ready}
                onClick={() =>
                  props.media?.status === "playing"
                    ? command({ kind: "pause" })
                    : void props.onPlay?.()
                }
              >
                {props.media?.status === "playing" ? t("Pause") : t("Lecture")}
              </ActionButton>
            </div>
          </Show>
          <Show
            when={props.media}
            fallback={
              <EmptyState icon="cd">
                {source()?.ready
                  ? t("Sélectionnez Lecture pour ouvrir les menus du DVD.")
                  : t("Branchez un lecteur et insérez un DVD vidéo.")}
              </EmptyState>
            }
          >
            {(media) => (
              <section class="dvd-content">
                <p class="muted">
                  <Show when={media().audioFormat} fallback={t("Audio DVD en attente.")}>
                    {(format) => (
                      <>
                        {t("Source")} : {(format().sampleRate / 1000).toLocaleString()} kHz ·{" "}
                        {format().channelMask.toString(2).split("1").length - 1} {t("canaux")}
                      </>
                    )}
                  </Show>
                  <Show when={output()}>
                    {(actual) => (
                      <>
                        <br />
                        <span role="status">
                          {t(
                            "Sortie : {0} kHz · {1} canaux · {2} bits de précision · DSP 64 bits",
                            (actual().sampleRate / 1000).toLocaleString(),
                            actual().channels,
                            actual().bits,
                          )}
                          {" · "}
                          <strong>
                            {actual().stereoDownmix
                              ? t(
                                  "Mixage stéréo ({0} → 2 canaux)",
                                  props
                                    .media!.audioFormat!.channelMask.toString(2)
                                    .replaceAll("0", "").length,
                                )
                              : t("Canaux d’origine conservés")}
                          </strong>
                        </span>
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
        </div>
      </div>
    </>
  );
}
