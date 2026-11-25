import { createEffect, createSignal, on, onCleanup } from "solid-js";
import type { ArtistReportEdition } from "../library/artist-report-editions";
import { ArtistReportDialog } from "./ArtistReportDialog";
import { DownloadButton } from "./DownloadButton";
import { t } from "../i18n";
/** Opening is not downloading: completion feedback follows the confirmed PDF publication only. */
export function ArtistReportExportButton(props: {
  identity: unknown;
  onExport: (edition: ArtistReportEdition, online: boolean) => Promise<unknown>;
  onCancel?: (() => void) | undefined;
}) {
  const [open, setOpen] = createSignal(false),
    [edition, setEdition] = createSignal<ArtistReportEdition>("print"),
    [online, setOnline] = createSignal(true),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [completed, setCompleted] = createSignal(false);
  let alive = true,
    generation = 0;
  createEffect(
    on(
      () => props.identity,
      () => {
        generation++;
        setBusy(false);
        setOpen(false);
        setError("");
        setCompleted(false);
      },
    ),
  );
  onCleanup(() => {
    alive = false;
    generation++;
  });
  function cancel() {
    generation++;
    props.onCancel?.();
    setBusy(false);
    setOpen(false);
    setError("");
  }
  async function confirm() {
    if (busy()) return;
    const ticket = ++generation;
    setBusy(true);
    setError("");
    try {
      await props.onExport(edition(), edition() !== "print" && online());
      if (alive && ticket === generation) {
        setBusy(false);
        setOpen(false);
        setCompleted(true);
      }
    } catch (failure) {
      if (alive && ticket === generation)
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (alive && ticket === generation) setBusy(false);
    }
  }
  return (
    <>
      <DownloadButton
        label={t("Télécharger la fiche de l’artiste en PDF")}
        icon="file-download"
        identity={props.identity}
        completed={completed()}
        busy={busy()}
        confirmOnResolve={false}
        onClick={() => {
          setCompleted(false);
          setOpen(true);
        }}
      />
      <ArtistReportDialog
        open={open()}
        edition={edition()}
        online={online()}
        busy={busy()}
        error={error()}
        onEdition={setEdition}
        onOnline={setOnline}
        onConfirm={() => void confirm()}
        onCancel={cancel}
      />
    </>
  );
}
