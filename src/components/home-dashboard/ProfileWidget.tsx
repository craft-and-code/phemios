import { RandomPlayback } from "./RandomPlayback";
import { IconButton } from "../../../packages/ui/IconButton";
import { AccountAvatarFace } from "../AccountAvatarFace";
import { createEffect, createMemo, createSignal, For, Show, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import { t } from "../../i18n";
import type { HomeDashboardProps } from "./types";
import { ListenLaterWidget } from "./ListenLaterWidget";
import { dailyHomeQuote } from "./quotes";
import { homeAvatarMaximumMiB, homeAvatarUrl } from "../../home/settings";
import { homeAvatarInstruments, type HomeAvatarInstrument } from "../../home/avatar-instruments";
import { InstrumentAvatar } from "../InstrumentAvatar";
import { errorMessage } from "../../library/aede-availability";

const instruments = Object.keys(homeAvatarInstruments) as HomeAvatarInstrument[];

/** Picking an avatar is an explicit host intent; this editor never fetches a typed URL or saves data. */
export function ProfileWidget(props: { host: HomeDashboardProps }) {
  const [editing, setEditing] = createSignal(false),
    [url, setUrl] = createSignal("");
  const quote = createMemo(() => dailyHomeQuote(props.host.clockNow ?? Date.now()));
  let chooser!: HTMLInputElement,
    urlField!: HTMLInputElement,
    trigger!: HTMLButtonElement,
    fileOwner: unknown,
    editorOwner: unknown,
    dialog: HTMLDialogElement | undefined;
  createEffect(() => {
    void props.host.identity;
    setEditing(false);
    setUrl("");
  });
  createEffect(() => {
    if (editing()) {
      urlField?.setCustomValidity("");
      dialog?.showModal();
    } else dialog?.close();
  });
  onCleanup(() => dialog?.close());
  function close() {
    setEditing(false);
    queueMicrotask(() => trigger?.focus());
  }
  return (
    <div class="home-profile">
      <div class="home-profile-main">
        <button
          ref={(element) => {
            trigger = element;
          }}
          type="button"
          class="home-avatar-button"
          aria-label={t("Modifier ma photo de profil")}
          aria-expanded={editing()}
          aria-haspopup="dialog"
          disabled={props.host.busy || props.host.account?.connected === false}
          onClick={() => {
            editorOwner = props.host.identity;
            setUrl(props.host.profile.avatarUrl ?? "");
            setEditing(!editing());
          }}
        >
          <AccountAvatarFace
            name={props.host.profile.name}
            url={props.host.profile.avatarUrl}
            instrument={props.host.profile.avatarInstrument}
            identity={props.host.identity}
          />
          <span class="home-avatar-edit">
            <Icon name="image" />
          </span>
        </button>
        <div>
          <p class="home-eyebrow">{t("Bienvenue chez vous")}</p>
          <Show when={props.host.account?.connected !== false}>
            <h3>{props.host.profile.name || t("Mon espace")}</h3>
          </Show>
          <Show when={props.host.profile.subtitle}>
            <p class="muted">{props.host.profile.subtitle}</p>
          </Show>
        </div>
      </div>
      <Show when={props.host.account?.error}>
        <p class="error" role="alert">
          {props.host.account?.error}
        </p>
      </Show>
      <Show when={props.host.account?.connected !== false}>
        <div class="home-profile-shortcuts">
          <RandomPlayback host={props.host} compact />
          <button
            type="button"
            disabled={!props.host.onRecentAlbums}
            onClick={() => props.host.onRecentAlbums?.()}
          >
            <Icon name="recent" />
            {t("Nouveauté")}
          </button>
        </div>
        <Show when={props.host.randomError}>
          <p class="error" role="alert">
            {props.host.randomError}
          </p>
        </Show>
        <ListenLaterWidget host={props.host} />
        <Show when={quote()}>
          {(value) => (
            <figure class="home-daily-quote">
              <figcaption>{t("Citation du jour")}</figcaption>
              <blockquote>{value().text}</blockquote>
              <p>— {value().author}</p>
              <a href={value().source} target="_blank" rel="noopener noreferrer">
                {value().work} · Wikisource
              </a>
            </figure>
          )}
        </Show>
      </Show>
      <Portal>
        <dialog
          ref={(element) => {
            dialog = element;
          }}
          class="confirmation-dialog home-avatar-editor"
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          aria-label={t("Photo de profil")}
        >
          <input
            ref={(element) => {
              chooser = element;
            }}
            class="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label={t("Choisir une photo sur mon appareil")}
            tabindex="-1"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file && fileOwner === props.host.identity && !props.host.busy) {
                props.host.onAvatarFile(file);
                close();
              }
            }}
          />
          <div class="home-avatar-editor-heading">
            <strong>{t("Photo de profil")}</strong>
            <IconButton
              type="button"
              class="icon-button quiet"
              autofocus
              label={t("Fermer")}
              onClick={close}
              icon={<Icon name="close" />}
            />
          </div>
          <div class="home-avatar-instruments" role="group" aria-label={t("Instruments")}>
            <For each={instruments}>
              {(instrument) => (
                <button
                  type="button"
                  class="home-avatar-instrument-choice"
                  aria-pressed={props.host.profile.avatarInstrument === instrument}
                  disabled={props.host.busy}
                  onClick={() => {
                    if (
                      editorOwner === props.host.identity &&
                      props.host.onAvatarInstrument(instrument)
                    )
                      close();
                  }}
                >
                  <span class="home-avatar-medallion">
                    <InstrumentAvatar instrument={instrument} />
                  </span>
                  <span>{t(homeAvatarInstruments[instrument])}</span>
                </button>
              )}
            </For>
          </div>
          <Button
            icon={<Icon name="upload" />}
            disabled={props.host.busy}
            onClick={() => {
              fileOwner = props.host.identity;
              chooser.click();
            }}
          >
            {t("Choisir sur mon appareil")}
          </Button>
          <p class="muted home-avatar-file-hint">
            {t(
              "PNG, JPEG ou WebP · {0} Mio maximum. La photo est réduite automatiquement.",
              homeAvatarMaximumMiB,
            )}
          </p>
          <form
            method="post"
            aria-label={t("Adresse de l’image")}
            onSubmit={(event) => {
              event.preventDefault();
              if (url().trim() && editorOwner === props.host.identity && !props.host.busy) {
                try {
                  if (props.host.onAvatarUrl(homeAvatarUrl(url().trim()))) close();
                } catch (failure) {
                  urlField.setCustomValidity(errorMessage(failure));
                  urlField.reportValidity();
                }
              }
            }}
          >
            <label>
              {t("Adresse de l’image")}
              <input
                ref={(element) => {
                  urlField = element;
                }}
                name="avatarUrl"
                type="url"
                required
                value={url()}
                placeholder="https://…"
                disabled={props.host.busy}
                onInput={(event) => {
                  event.currentTarget.setCustomValidity("");
                  setUrl(event.currentTarget.value);
                }}
              />
            </label>
            <Button type="submit" disabled={props.host.busy}>
              {t("Utiliser cette image")}
            </Button>
          </form>
          <Button
            disabled={
              props.host.busy ||
              !(props.host.profile.avatarUrl || props.host.profile.avatarInstrument)
            }
            onClick={() => {
              if (editorOwner === props.host.identity && props.host.onAvatarClear()) close();
            }}
          >
            {props.host.profile.avatarInstrument
              ? t("Retirer le médaillon")
              : t("Retirer la photo")}
          </Button>
        </dialog>
      </Portal>
    </div>
  );
}
