import { createMemo, createSignal, createUniqueId, For, onCleanup, onMount, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import {
  musicBrainzCreditCandidates,
  musicBrainzEditor,
  musicBrainzEditNote,
  type ContributionKind,
} from "../library/musicbrainz-contribution";
import type { TrackCredit, ExternalTrackCredit } from "../library/track-detail";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import "./MusicBrainzContribution.css";

export interface MusicBrainzContributionProps {
  kind: ContributionKind;
  title: string;
  mbid?: string | null | undefined;
  credits?: readonly (TrackCredit | ExternalTrackCredit)[] | undefined;
  initiallyOpen?: boolean | undefined;
  onCopy?: (text: string) => Promise<void>;
}

function ContributionDialog(
  props: MusicBrainzContributionProps & { url: string; onClose: () => void },
) {
  const id = createUniqueId();
  let dialog: HTMLDialogElement | undefined;
  let active = true;
  const [selected, setSelected] = createSignal<readonly string[]>([]);
  const [source, setSource] = createSignal("");
  const [copyStatus, setCopyStatus] = createSignal<"copied" | "failed">();
  const credits = createMemo(() => musicBrainzCreditCandidates(props.credits ?? []));
  const note = () =>
    musicBrainzEditNote(
      credits().filter((credit) => selected().includes(credit)),
      source(),
    );
  async function copy() {
    const text = note();
    if (!text) return;
    try {
      await (props.onCopy ?? ((value) => navigator.clipboard.writeText(value)))(text);
      if (active && note() === text) setCopyStatus("copied");
    } catch {
      if (active && note() === text) setCopyStatus("failed");
    }
  }
  onMount(() => dialog?.showModal());
  onCleanup(() => {
    active = false;
    dialog?.close();
  });
  return (
    <Portal>
      <dialog
        ref={(element) => (dialog = element)}
        class="confirmation-dialog musicbrainz-contribution"
        aria-labelledby={`${id}-title`}
        onClose={props.onClose}
      >
        <h2 id={`${id}-title`}>{t("Contribuer à MusicBrainz")}</h2>
        <p>
          <strong>{props.title}</strong>
        </p>
        <p class="muted">
          {t(
            props.kind === "release"
              ? "Ajoutez les crédits de cette édition dans l’éditeur de relations. Pour un crédit de piste, choisissez l’enregistrement correspondant."
              : "Ajoutez les crédits de cet enregistrement dans son éditeur MusicBrainz.",
          )}{" "}
          {t("Vérifiez les crédits et citez leur source avant de valider sur MusicBrainz.")}
        </p>
        <Show when={credits().length}>
          <fieldset>
            <legend>{t("Crédits locaux disponibles")}</legend>
            <For each={credits()}>
              {(credit) => (
                <label class="musicbrainz-credit-choice">
                  <input
                    type="checkbox"
                    checked={selected().includes(credit)}
                    onChange={(event) => {
                      setSelected((values) =>
                        event.currentTarget.checked
                          ? [...values, credit]
                          : values.filter((value) => value !== credit),
                      );
                      setCopyStatus(undefined);
                    }}
                  />
                  <span>{credit}</span>
                </label>
              )}
            </For>
          </fieldset>
        </Show>
        <label class="musicbrainz-note-field">
          {t("Source de la modification")}
          <input
            type="text"
            maxLength={1000}
            autocomplete="off"
            placeholder={t("Par exemple, livret du CD, page 4")}
            value={source()}
            onInput={(event) => {
              setSource(event.currentTarget.value);
              setCopyStatus(undefined);
            }}
          />
        </label>
        <Show when={note()}>
          <label class="musicbrainz-note-field">
            {t("Brouillon de note pour MusicBrainz")}
            <textarea readonly rows={3} value={note()} />
          </label>
        </Show>
        <div class="confirmation-actions">
          <ActionButton type="button" autofocus onClick={() => dialog?.close()}>
            {t("Fermer")}
          </ActionButton>
          <ActionButton type="button" icon="copy" disabled={!note()} onClick={() => void copy()}>
            {t("Copier le brouillon")}
          </ActionButton>
          <a class="metadata-link" href={props.url} target="_blank" rel="noreferrer">
            {t("Ouvrir l’éditeur MusicBrainz")} <Icon name="external" />
          </a>
        </div>
        <Show when={copyStatus()}>
          <p role="status">
            {t(
              copyStatus() === "copied"
                ? "Brouillon copié."
                : "Copie indisponible. Sélectionnez le texte du brouillon pour le copier.",
            )}
          </p>
        </Show>
      </dialog>
    </Portal>
  );
}

/** Prepare a browser handoff for one identified edition or recording. */
export function MusicBrainzContribution(props: MusicBrainzContributionProps) {
  return (
    <Show when={musicBrainzEditor(props.kind, props.mbid)} keyed>
      {(url) => <ContributionEntry {...props} url={url} />}
    </Show>
  );
}

function ContributionEntry(props: MusicBrainzContributionProps & { url: string }) {
  const [open, setOpen] = createSignal(props.initiallyOpen === true);
  let trigger: HTMLButtonElement | undefined;
  const openedFromAudit = props.initiallyOpen === true;
  return (
    <>
      <ActionButton
        ref={(button) => (trigger = button)}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t("Contribuer à MusicBrainz")}
      </ActionButton>
      <Show when={open()}>
        <ContributionDialog
          {...props}
          onClose={() => {
            setOpen(false);
            if (openedFromAudit) trigger?.focus({ preventScroll: true });
          }}
        />
      </Show>
    </>
  );
}
