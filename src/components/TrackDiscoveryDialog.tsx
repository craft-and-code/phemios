import {
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onCleanup,
  onMount,
  Show,
  type JSX,
} from "solid-js";
import { Portal } from "solid-js/web";
import { CheckboxRow } from "../../packages/ui";
import { locale, t } from "../i18n";
import { musicEntityLink } from "../library/music-entity";
import { trackDuration } from "../library/detail-format";
import type { DiscoveryReason, DiscoveryTrack } from "../library/track-discovery";
import { trackCreditDescription } from "../library/track-detail";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import "./TrackDiscovery.css";

/** A normal click opens the dialog, and the URL also works in a new tab. */
export function TrackDiscoveryLink(props: { reference: string; onOpen: () => void }) {
  return (
    <a
      class="phemios-button"
      href={musicEntityLink(props.reference) + "?discover=1"}
      aria-haspopup="dialog"
      onClick={(event) => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        props.onOpen();
      }}
    >
      {t("Découvrir depuis cette piste")}
    </a>
  );
}

const filters = [
  ["all", "Tous"],
  ["credit", "Crédits communs"],
  ["work", "Même œuvre"],
  ["tempo", "Tempo proche"],
] as const;

function explain(reason: DiscoveryReason) {
  switch (reason.kind) {
    case "credit":
      return t(
        "Crédit commun · {0} · {1}",
        reason.name,
        trackCreditDescription({ role: reason.role, attributes: [] }),
      );
    case "work":
      return reason.title
        ? t("Même œuvre · {0}", reason.title)
        : t("Même œuvre · autre enregistrement");
    case "tempo": {
      const format = (value: number) =>
        value.toLocaleString(locale(), { maximumFractionDigits: 1 });
      return t(
        "Tempo estimé · {0} BPM contre {1} BPM",
        format(reason.bpm),
        format(reason.seed_bpm),
      );
    }
  }
}

export function TrackDiscoveryDialog(props: {
  title: string;
  subtitle: string;
  release: string | null;
  rows: readonly DiscoveryTrack[] | undefined;
  artwork: (release: string | null) => JSX.Element;
  busy: boolean;
  error: string;
  appendReason: string;
  onAppend: (references: readonly string[]) => Promise<number>;
  onRetry: () => void;
  onClose: () => void;
}) {
  const id = createUniqueId();
  let dialog: HTMLDialogElement | undefined;
  let close: HTMLButtonElement | undefined;
  let opener: HTMLElement | undefined;
  let disposed = false;
  onMount(() => {
    if (document.activeElement instanceof HTMLElement) opener = document.activeElement;
    dialog?.showModal();
    close?.focus();
  });
  onCleanup(() => {
    disposed = true;
    dialog?.close();
    queueMicrotask(() => {
      if (opener?.isConnected && document.activeElement === document.body) opener.focus();
    });
  });

  const [filter, setFilter] = createSignal<(typeof filters)[number][0]>("all");
  const [choices, setChoices] = createSignal<ReadonlySet<string>>();
  const [added, setAdded] = createSignal<ReadonlySet<string>>(new Set());
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal("");
  const [feedback, setFeedback] = createSignal("");
  const available = createMemo(() =>
    filters.filter(
      ([kind]) =>
        kind === "all" ||
        props.rows?.some((row) => row.reasons.some((reason) => reason.kind === kind)),
    ),
  );
  const active = () => (available().some(([kind]) => kind === filter()) ? filter() : "all");
  const visible = createMemo(() =>
    (props.rows ?? []).filter(
      (row) => active() === "all" || row.reasons.some((reason) => reason.kind === active()),
    ),
  );
  const selected = createMemo(
    () => choices() ?? new Set(props.rows?.slice(0, 2).map((row) => row.reference)),
  );
  const admitted = createMemo(() =>
    visible().filter((row) => selected().has(row.reference) && !added().has(row.reference)),
  );
  const canAppend = () => !pending() && !props.busy && !props.appendReason && !!admitted().length;
  function toggle(reference: string, checked: boolean) {
    const next = new Set(selected());
    if (checked) next.add(reference);
    else next.delete(reference);
    setChoices(next);
    setFeedback("");
    setError("");
  }
  async function append() {
    if (!canAppend()) return;
    const references = admitted().map((row) => row.reference);
    setChoices(selected());
    setPending(true);
    setError("");
    setFeedback("");
    try {
      const count = await props.onAppend(references);
      if (disposed || !count) return;
      setAdded(new Set([...added(), ...references.slice(0, count)]));
      setFeedback(
        t(count === 1 ? "{0} piste ajoutée à la file" : "{0} pistes ajoutées à la file", count),
      );
    } catch (failure) {
      if (!disposed) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (!disposed) setPending(false);
    }
  }

  return (
    <Portal>
      <dialog
        ref={(node) => {
          dialog = node;
        }}
        class="track-discovery"
        aria-labelledby={id}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <header class="track-discovery-heading">
          <h2 id={id}>
            <Icon name="compass" />
            {t("Découvrir depuis cette piste")}
          </h2>
          <button
            ref={(node) => {
              close = node;
            }}
            type="button"
            class="icon-button quiet icon-close"
            aria-label={t("Fermer")}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div class="track-discovery-seed">
          {props.artwork(props.release)}
          <span>
            <strong>{props.title}</strong>
            <small>{props.subtitle}</small>
          </span>
        </div>
        <Show when={props.busy}>
          <p role="status">{t("Recherche de pistes…")}</p>
        </Show>
        <Feedback error persistent message={props.error || error()} />
        <Show when={props.error || error()}>
          <ActionButton
            type="button"
            disabled={pending() || props.busy}
            onClick={() => {
              setError("");
              props.onRetry();
            }}
          >
            {t("Actualiser les suggestions")}
          </ActionButton>
        </Show>
        <Show when={props.rows}>
          <Show when={available().length > 1}>
            <div
              class="track-discovery-filters"
              role="group"
              aria-label={t("Type de rapprochement")}
            >
              <For each={available()}>
                {([kind, label]) => (
                  <ActionButton
                    type="button"
                    aria-pressed={active() === kind}
                    disabled={pending()}
                    onClick={() => {
                      setFilter(kind);
                      setFeedback("");
                    }}
                  >
                    {t(label)}
                  </ActionButton>
                )}
              </For>
            </div>
          </Show>
          <Show
            when={visible().length}
            fallback={<p>{t("Aucune piste liée dans cette bibliothèque.")}</p>}
          >
            <ul class="track-discovery-list" aria-label={t("Pistes proposées")}>
              <For each={visible()}>
                {(row) => (
                  <li>
                    <CheckboxRow
                      labelProps={{ class: "track-discovery-choice" }}
                      aria-label={t("Sélectionner {0}", row.title)}
                      checked={selected().has(row.reference) && !added().has(row.reference)}
                      disabled={pending() || added().has(row.reference)}
                      onChange={(event) => toggle(row.reference, event.currentTarget.checked)}
                    >
                      {props.artwork(row.release)}
                      <span class="track-discovery-track">
                        <strong>{row.title}</strong>
                        <small>
                          {[row.artist_name, row.album_title].filter(Boolean).join(" · ")}
                        </small>
                        <For
                          each={row.reasons.filter(
                            (reason) => active() === "all" || reason.kind === active(),
                          )}
                        >
                          {(reason) => <span>{explain(reason)}</span>}
                        </For>
                      </span>
                      <span class="track-discovery-meta">
                        <small>
                          {row.duration_ms === null ? "—" : trackDuration(row.duration_ms)}
                        </small>
                        <Show when={added().has(row.reference)}>
                          <small>{t("Dans la file")}</small>
                        </Show>
                      </span>
                    </CheckboxRow>
                  </li>
                )}
              </For>
            </ul>
            <footer class="track-discovery-footer">
              <span role="status">
                {feedback() ||
                  t(
                    visible().length === 1
                      ? "{0} piste de la bibliothèque"
                      : "{0} pistes de la bibliothèque",
                    visible().length,
                  )}
              </span>
              <ActionButton
                type="button"
                icon="plus"
                class="primary"
                disabled={!canAppend()}
                title={props.appendReason || undefined}
                busy={pending()}
                onClick={() => void append()}
              >
                {admitted().length
                  ? t(
                      admitted().length === 1
                        ? "Ajouter {0} piste à la file"
                        : "Ajouter {0} pistes à la file",
                      admitted().length,
                    )
                  : t("Ajouter à la file")}
              </ActionButton>
            </footer>
            <Show when={!pending() && props.appendReason}>
              <small>{props.appendReason}</small>
            </Show>
          </Show>
        </Show>
      </dialog>
    </Portal>
  );
}
