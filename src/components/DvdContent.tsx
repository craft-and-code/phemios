import { Show } from "solid-js";
import {
  choiceLabel,
  type DvdCommand,
  type DvdMedia,
  type DvdSource,
  type VideoMode,
} from "../dvd/model";
import { collectionDuration } from "../library/detail-format";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import { EmptyState } from "./EmptyState";
import { t } from "../i18n";
import "./DvdContent.css";
/** DVD presentation shared by the native view and component explorer. */
export function DvdContent(props: {
  mode?: VideoMode;
  sources?: readonly DvdSource[];
  selected?: string;
  onSelect?: (id: string) => unknown;
  onPlay?: () => unknown;
  media: DvdMedia | undefined;
  busy: boolean;
  error: string;
  onCommand: (command: DvdCommand) => unknown;
}) {
  const bluray = () => props.mode === "bluray";
  const programmes = () => props.media?.programmes ?? [];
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
  const empty = () => (
    <EmptyState icon="cd">
      {bluray()
        ? source()?.ready
          ? t("Sélectionnez Lecture pour ouvrir le Blu-ray.")
          : t(
              "Ouvrez un dossier de Blu-ray déjà déchiffré : celui qui contient BDMV. Phémios lit l’image et le son sans l’ajouter à la bibliothèque.",
            )
        : source()?.ready
          ? t("Sélectionnez Lecture pour ouvrir les menus du DVD.")
          : t("Branchez un lecteur et insérez un DVD vidéo.")}
    </EmptyState>
  );
  return (
    <>
      <Feedback error persistent message={props.error} />
      {/* Without a source or disc, the message fills the page as it does in the CD view. */}
      <Show when={props.sources?.length || props.media} fallback={empty()}>
        <div classList={{ "cd-workspace": !!props.sources?.length }}>
          <Show when={props.sources?.length}>
            <aside class="cd-source">
              <div class="cd-disc-art dvd-disc-art" aria-hidden="true">
                <span />
                <b>{bluray() ? "Blu-ray" : "DVD"}</b>
              </div>
              <ChoiceSelect
                label={bluray() ? t("Source Blu-ray") : t("Source DVD")}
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
                    {bluray()
                      ? "Blu-ray"
                      : source()?.kind === "iso"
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
            <Show when={props.media} fallback={empty()}>
              {(media) => (
                <section class="dvd-content">
                  <p class="muted">
                    <Show
                      when={media().audioFormat}
                      fallback={bluray() ? t("Audio en attente.") : t("Audio DVD en attente.")}
                    >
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
                  <Show when={!bluray()}>
                    <div class="dvd-actions" role="group" aria-label={t("Lecture DVD")}>
                      <ActionButton
                        icon="list"
                        disabled={props.busy || media().status === "idle"}
                        onClick={() => command({ kind: "menu" })}
                      >
                        {t("Menu du DVD")}
                      </ActionButton>
                    </div>
                  </Show>
                  <Show when={media().unreadable}>
                    {(count) => (
                      <p class="muted">
                        {count() === 1
                          ? t("Un programme de ce disque est illisible et n’est pas proposé.")
                          : t(
                              "{0} programmes de ce disque sont illisibles et ne sont pas proposés.",
                              count(),
                            )}
                      </p>
                    )}
                  </Show>
                  <div class="dvd-selectors">
                    <Show when={programmes().length > 1}>
                      <label>
                        <span>{t("Programme")}</span>
                        <ChoiceSelect
                          label={t("Programme")}
                          value={String(media().title)}
                          options={programmes().map((length, index) => ({
                            value: String(index),
                            label: `${t("Programme")} ${index + 1} · ${collectionDuration(length)}`,
                          }))}
                          disabled={props.busy}
                          onChange={(value) => command({ kind: "title", index: Number(value) })}
                        />
                      </label>
                    </Show>
                    <Show when={!bluray() && media().titles > 1}>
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
                    <Show when={media().chapters > (bluray() ? 1 : 0)}>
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
                            label:
                              c.id === -1 ? t("Son désactivé") : choiceLabel(c, media().audios),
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
                            label:
                              c.id === -1
                                ? t("Aucun sous-titre")
                                : choiceLabel(c, media().subtitles),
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
      </Show>
    </>
  );
}
