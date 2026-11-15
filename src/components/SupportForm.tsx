import { createSignal, createUniqueId, Show } from "solid-js";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import "./SupportForm.css";

export function SupportForm(props: {
  canSend: boolean;
  ready: boolean;
  reportFailed?: boolean;
  report: string;
  refresh: () => void;
  download: (report: string) => Promise<boolean>;
  send: (ticket: string) => Promise<void>;
}) {
  const id = createUniqueId();
  const [attach, setAttach] = createSignal(true),
    [busy, setBusy] = createSignal<"" | "send" | "download">(""),
    [error, setError] = createSignal(""),
    [sent, setSent] = createSignal(""),
    [downloaded, setDownloaded] = createSignal(false);
  let pending: { submission: string; id: string } | undefined;

  async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    if (busy() || sent() || !props.canSend || (attach() && !props.ready)) return;
    const input = new FormData(event.currentTarget);
    const subject = String(input.get("subject") ?? "").trim();
    const description = String(input.get("description") ?? "").trim();
    if (!subject || !description) {
      setError(t("Renseignez le sujet et la description."));
      const field = event.currentTarget.elements.namedItem(!subject ? "subject" : "description");
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    setBusy("send");
    setError("");
    try {
      const payload = {
        subject,
        description,
        replyTo: String(input.get("replyTo") ?? "").trim(),
        ...(attach() ? { diagnostic: JSON.parse(props.report) as unknown } : {}),
      };
      const submission = JSON.stringify(payload);
      if (pending?.submission !== submission) pending = { submission, id: crypto.randomUUID() };
      await props.send(JSON.stringify({ id: pending.id, ...payload }));
      setSent(pending.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Envoi du ticket indisponible."));
    } finally {
      setBusy("");
    }
  }

  async function download() {
    if (busy() || !props.ready) return;
    setBusy("download");
    setError("");
    setDownloaded(false);
    try {
      setDownloaded(await props.download(props.report));
    } catch {
      setError(t("Téléchargement du rapport indisponible."));
    } finally {
      setBusy("");
    }
  }

  return (
    <section class="page support-page">
      <header class="section-heading">
        <h1 class="page-title">{t("Support")}</h1>
      </header>
      <p id={`${id}-purpose`}>
        {t(
          "Signalez un problème, proposez une nouvelle fonction ou suggérez une amélioration. Pour un problème, expliquez comment le reproduire. Pour une idée, dites ce qui vous serait utile et dans quelle situation.",
        )}
      </p>
      <Show
        when={!sent()}
        fallback={<p role="status">{t("Ticket reçu. Référence : {0}", sent())}</p>}
      >
        <form
          class="settings-card support-form"
          method="post"
          aria-describedby={`${id}-purpose`}
          onSubmit={(event) => void submit(event)}
        >
          <label for={`${id}-subject`}>{t("Sujet (obligatoire)")}</label>
          <input id={`${id}-subject`} name="subject" required maxLength={120} />
          <label for={`${id}-description`}>{t("Description (obligatoire)")}</label>
          <textarea
            id={`${id}-description`}
            name="description"
            required
            rows={6}
            maxLength={8000}
          />
          <label for={`${id}-email`}>{t("Adresse de réponse (facultative)")}</label>
          <input
            id={`${id}-email`}
            name="replyTo"
            type="email"
            autocomplete="email"
            maxLength={254}
          />
          <fieldset>
            <legend>{t("Diagnostic joint")}</legend>
            <label class="check">
              <input
                name="diagnostic"
                type="checkbox"
                checked={attach()}
                disabled={!!busy()}
                onChange={(e) => setAttach(e.currentTarget.checked)}
              />
              <span>{t("Joindre le diagnostic au ticket")}</span>
            </label>
            <p>
              {t(
                "Le diagnostic exclut les identifiants, adresses de serveur, chemins et titres de la bibliothèque. Relisez aussi votre description avant l’envoi.",
              )}
            </p>
            <details>
              <summary>{t("Voir exactement les données du diagnostic")}</summary>
              <Show
                when={props.ready}
                fallback={
                  <p role="status">
                    {props.reportFailed
                      ? t(
                          "Le diagnostic n’a pas pu être préparé. Actualisez-le ou envoyez le ticket sans pièce jointe.",
                        )
                      : t("Préparation du diagnostic…")}
                  </p>
                }
              >
                <pre tabindex="0">{props.report}</pre>
              </Show>
            </details>
            <div class="settings-actions support-actions">
              <ActionButton
                type="button"
                icon="refresh"
                onClick={props.refresh}
                disabled={!!busy() || (!props.ready && !props.reportFailed)}
              >
                {t("Actualiser")}
              </ActionButton>
              <ActionButton
                type="button"
                icon="download"
                disabled={!props.ready || !!busy()}
                busy={busy() === "download"}
                onClick={() => void download()}
              >
                {t("Télécharger le rapport")}
              </ActionButton>
            </div>
          </fieldset>
          <Show when={!props.canSend}>
            <p class="muted">
              {t(
                "L’envoi au support n’est pas configuré pour cette version. Vous pouvez télécharger le rapport.",
              )}
            </p>
          </Show>
          <Feedback error persistent message={error()} />
          <Show when={downloaded()}>
            <p role="status">{t("Rapport téléchargé.")}</p>
          </Show>
          <div class="settings-actions support-submit">
            <ActionButton
              class="primary"
              type="submit"
              busy={busy() === "send"}
              disabled={busy() === "download" || !props.canSend || (attach() && !props.ready)}
            >
              {t("Envoyer le ticket")}
            </ActionButton>
          </div>
        </form>
      </Show>
    </section>
  );
}
