import { Feedback } from "./Feedback";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { t } from "../i18n";
import { createSignal, Show } from "solid-js";

/** Keep the confirmation and any write error above the history layout. */
export function HistoryResetView(props: {
  writable: boolean;
  readOnly: boolean;
  onConfirm: () => Promise<void>;
}) {
  const [confirm, setConfirm] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  async function reset() {
    if (!props.writable || busy()) return;
    setBusy(true);
    setError("");
    try {
      await props.onConfirm();
      setConfirm(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={!props.writable || busy()}
        title={props.readOnly ? t("Ce compte est en lecture seule.") : undefined}
        onClick={() => {
          setError("");
          setConfirm(true);
        }}
      >
        {t("Réinitialiser l’historique")}
      </button>
      <Show when={confirm()}>
        <ConfirmationDialog
          title={t("Réinitialiser l’historique")}
          description={t(
            "Effacer toutes les écoutes, les scrobbles et leurs compteurs pour ce compte ? Les favoris, notes et collections sont conservés. Une lecture en cours pourra ensuite ajouter une nouvelle écoute.",
          )}
          confirmLabel={t("Effacer mon historique")}
          busy={busy()}
          onCancel={() => setConfirm(false)}
          onConfirm={() => void reset()}
        >
          <Feedback error persistent message={error()} />
        </ConfirmationDialog>
      </Show>
    </>
  );
}
