import { Feedback } from "./Feedback";
import { createEffect, createMemo, createSignal, Show } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { useLibrary } from "../library/context";
import { referenceSource } from "../library/sources";
import { DownloadButton } from "./DownloadButton";
import { LyricsVersionDialog } from "./LyricsVersionDialog";
import { lyricsResult, trackLyricsJob } from "../library/lyrics-versions";
/** Explicit LRCLIB acquisition delegates exact-track scope and sidecar preservation to Aède.
 * The download check follows confirmed completion, and replaced owners cannot inherit old jobs.
 */
export function LyricsDownload(props: { reference: string }) {
  const library = useLibrary();
  const identity = createMemo(
    () => ({ reference: props.reference, session: library.sessionFor(props.reference) }),
    undefined,
    { equals: (a, b) => a.reference === b.reference && a.session === b.session },
  );
  type Identity = ReturnType<typeof identity>;
  const [dismissed, setDismissed] = createSignal<{ held: Identity; id: number }>();
  const [submitting, setSubmitting] = createSignal<Identity>(),
    [submitted, setSubmitted] = createSignal<{ held: Identity; id: number }>(),
    [cancelled, setCancelled] = createSignal<Identity>(),
    [error, setError] = createSignal<{ held: Identity; message: string }>();
  const [open, setOpen] = createSignal<Identity>();
  const job = createMemo(() => {
    const current = identity();
    if (current.session?.account.role === "admin")
      return trackLyricsJob(library.tasks.jobs(), current.reference);
  });
  const verdict = createMemo(() => lyricsResult(job()));
  const notice = () => {
    switch (verdict()?.status) {
      case "missing":
        return t("Aucune parole compatible n’a été trouvée.");
      case "instrumental":
        return t("Le fournisseur indique que cette piste est instrumentale.");
      default:
        return "";
    }
  };
  const versions = () => {
    const result = verdict();
    return result?.status === "choose" ? result.versions : undefined;
  };
  // Open the chooser after this button's own lookup. Album/queue batches never
  // interrupt playback with dialogs; their choices remain on the track.
  let prompted: ReturnType<typeof submitted>;
  createEffect(() => {
    const request = submitted();
    const current = identity();
    if (
      request?.held === current &&
      request.id === job()?.task_id &&
      request !== prompted &&
      cancelled() !== current &&
      versions()
    ) {
      prompted = request;
      setOpen(current);
    }
  });
  const active = () =>
    submitting() === identity() || ["queued", "running"].includes(job()?.status ?? "");
  async function fetchWords(candidate?: number) {
    const held = identity();
    if (!held.session || active()) return;
    setOpen(undefined);
    setSubmitting(held);
    setCancelled(undefined);
    setError(undefined);
    try {
      const info = await requestAede<{ capabilities?: string[] }>(
        "/api/v1/status",
        {},
        "GET",
        null,
        referenceSource(held.reference),
        held.session,
      );
      if (!info.capabilities?.includes("fetch_track_lyrics"))
        throw new Error(t("Mettez à jour puis redémarrez Aède pour télécharger les paroles."));
      if (!held.session || held !== identity()) throw new Error(t("Session invalide."));
      if (cancelled() === held) return;
      if (candidate !== undefined && !info.capabilities.includes("lyrics_versions"))
        throw new Error(t("Mettez à jour puis redémarrez Aède pour télécharger les paroles."));
      const id =
        candidate === undefined
          ? await library.tasks.start("lyrics", held.reference, false)
          : await library.tasks.chooseLyrics(held.reference, candidate);
      if (held === identity()) {
        setSubmitted({ held, id });
        if (cancelled() === held) await library.tasks.cancel(id, referenceSource(held.reference));
      }
    } catch (failure) {
      if (held === identity()) setError({ held, message: String(failure) });
    } finally {
      if (submitting() === held) setSubmitting(undefined);
    }
  }
  const failure = () => (error()?.held === identity() ? (error()?.message ?? "") : "");
  const taskFailure = () =>
    dismissed()?.held === identity() && dismissed()?.id === job()?.task_id
      ? ""
      : job()?.tracking_error ||
        (job() &&
        !active() &&
        (job()?.status !== "completed" || (job()?.result && job()?.result?.exit_code !== 0))
          ? job()?.error?.message ||
            job()?.result?.stderr.trim().slice(0, 800) ||
            t("Téléchargement impossible.")
          : "");
  return (
    <span class="lyrics-action">
      <DownloadButton
        label={
          versions()
            ? t("Choisir la version des paroles")
            : t("Télécharger les paroles · LRCLIB, sans clé API")
        }
        icon="lyrics-download"
        identity={identity()}
        disabled={identity().session?.account.role !== "admin"}
        busy={active()}
        completed={
          job()?.status === "completed" &&
          (!job()?.result || job()?.result?.exit_code === 0) &&
          (verdict()?.status === "written" || (!verdict() && job()?.task_kind !== "lyrics"))
        }
        confirmOnResolve={false}
        cancelLabel={t("Arrêter le téléchargement des paroles")}
        onCancel={() => {
          const held = identity(),
            current = job();
          if (
            cancelled() === held ||
            !held.session ||
            held.session !== library.sessionFor(held.reference)
          )
            return;
          setCancelled(held);
          if (current)
            void library.tasks
              .cancel(current.task_id, referenceSource(held.reference))
              .catch((failure) => {
                if (held === identity()) {
                  setCancelled(undefined);
                  setError({ held, message: String(failure) });
                }
              });
        }}
        onClick={() => (versions() ? setOpen(identity()) : fetchWords())}
      />
      <Show when={open() === identity() && versions()} keyed>
        {(choices) => (
          <LyricsVersionDialog
            versions={choices}
            onChoose={(candidate) => void fetchWords(candidate)}
            onClose={() => setOpen(undefined)}
          />
        )}
      </Show>
      <Show
        when={notice() && !(dismissed()?.held === identity() && dismissed()?.id === job()?.task_id)}
      >
        <Feedback
          class="lyrics-action-result"
          message={notice()}
          onClose={() => setDismissed({ held: identity(), id: job()!.task_id })}
        />
      </Show>
      <Show when={failure() || taskFailure()}>
        <Feedback
          class="lyrics-action-result"
          error
          message={failure() || taskFailure()}
          onClose={() => {
            setError(undefined);
            const current = job();
            if (current) setDismissed({ held: identity(), id: current.task_id });
          }}
        />
      </Show>
    </span>
  );
}
