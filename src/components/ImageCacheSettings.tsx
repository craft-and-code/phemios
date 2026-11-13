import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { t } from "../i18n";
import { bytesLabel } from "../library/statistics";
import type { ImageCacheAction, ImageCacheUsage } from "../platform/desktop";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";

/** Manage only the persistent artwork stored on this device. */
export function ImageCacheSettings(props: {
  request: (action: ImageCacheAction) => Promise<ImageCacheUsage>;
}) {
  const [usage, setUsage] = createSignal<ImageCacheUsage>();
  const [draft, setDraft] = createSignal<string>();
  const [pending, setPending] = createSignal<ImageCacheAction["kind"]>();
  const [error, setError] = createSignal("");
  const [message, setMessage] = createSignal("");
  let mounted = true;
  let form: HTMLFormElement | undefined;
  const value = () => draft() ?? String(usage()?.limitMib ?? "");

  async function run(action: ImageCacheAction) {
    if (pending()) return;
    setPending(action.kind);
    if (action.kind !== "status" || !usage()) setError("");
    if (action.kind !== "status") setMessage("");
    try {
      const current = await props.request(action);
      if (!mounted) return;
      setUsage(current);
      if (action.kind === "limit") {
        setDraft(undefined);
        setMessage(t("Plafond du cache enregistré."));
      } else if (action.kind === "clear") {
        setMessage(t("Images en cache supprimées."));
      }
    } catch (failure) {
      if (mounted) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (mounted) setPending(undefined);
    }
  }

  onMount(() => {
    void run({ kind: "status" });
    const refresh = window.setInterval(() => {
      if (usage() && !document.hidden && !form?.contains(document.activeElement))
        void run({ kind: "status" });
    }, 5000);
    onCleanup(() => window.clearInterval(refresh));
  });
  onCleanup(() => {
    mounted = false;
  });

  return (
    <div class="settings-card">
      <h2>{t("Cache des images")}</h2>
      <Show when={usage()}>
        {(current) => (
          <>
            <p aria-live="polite">{t("Espace occupé · {0}", bytesLabel(current().usedBytes))}</p>
            <form
              ref={(element) => {
                form = element;
              }}
              class="image-cache-form"
              method="post"
              aria-label={t("Cache des images")}
              onSubmit={(event) => {
                event.preventDefault();
                if (Number(value()) !== current().limitMib)
                  void run({ kind: "limit", mib: Number(value()) });
              }}
            >
              <label>
                {t("Plafond sur cet appareil (Mio)")}
                <input
                  name="limitMib"
                  type="number"
                  min="0"
                  max={current().maxMib}
                  step="1"
                  required
                  value={value()}
                  readOnly={pending() === "limit"}
                  onInput={(event) => setDraft(event.currentTarget.value)}
                />
              </label>
              <div class="settings-actions">
                <ActionButton
                  type="submit"
                  disabled={!!pending() || value() === String(current().limitMib)}
                  busy={pending() === "limit"}
                >
                  {t("Appliquer le plafond")}
                </ActionButton>
                <ActionButton
                  type="button"
                  icon="trash"
                  disabled={!!pending() || current().usedBytes === 0}
                  busy={pending() === "clear"}
                  onClick={() => void run({ kind: "clear" })}
                >
                  {t("Vider les images")}
                </ActionButton>
              </div>
            </form>
            <p class="muted">
              {t(
                "Les images les moins récemment consultées sont supprimées en premier. Saisissez 0 pour désactiver le cache sur disque.",
              )}
            </p>
          </>
        )}
      </Show>
      <Show when={!usage() && pending() === "status"}>
        <p role="status">{t("Calcul de l’espace occupé…")}</p>
      </Show>
      <Feedback error message={error()} onClose={() => setError("")} />
      <Feedback message={message()} onClose={() => setMessage("")} />
    </div>
  );
}
