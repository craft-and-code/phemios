import { createSignal, Show } from "solid-js";
import { t } from "../i18n";
import type { PortraitAttribution } from "../library/music-entity";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { ActionButton } from "./ActionButton";

export function ContributorPortraitView(props: {
  name: string;
  attribution: PortraitAttribution | null;
  image?: string | undefined;
  error?: string;
  loading?: boolean;
  onImport?: ((file: string) => Promise<void>) | undefined;
  onDownload?: (() => Promise<void>) | undefined;
}) {
  const [file, setFile] = createSignal("");
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal("");
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!props.onImport || !file().trim()) return;
    const input = file();
    await run(() => props.onImport!(input));
  }
  async function run(action: () => Promise<void>) {
    if (pending()) return;
    setPending(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(false);
    }
  }
  return (
    <Show
      when={props.attribution}
      fallback={
        <Show when={props.onImport}>
          <details class="catalogue-relation contributor-portrait">
            <summary>{t("Importer un portrait")}</summary>
            <div class="contributor-portrait-actions">
              <Show when={props.onDownload}>
                {(download) => (
                  <ActionButton
                    type="button"
                    disabled={pending()}
                    busy={pending()}
                    onClick={() => void run(download())}
                  >
                    {t("Télécharger le portrait")}
                  </ActionButton>
                )}
              </Show>
              <a
                class="phemios-button phemios-button-secondary action-button"
                href={`https://www.wikidata.org/w/index.php?search=${encodeURIComponent(props.name)}`}
                target="_blank"
                rel="noreferrer"
              >
                <span>{t("Rechercher sur Wikidata")}</span>
              </a>
            </div>
            <form onSubmit={(event) => void submit(event)}>
              <label>
                {t("Lien du fichier Wikimedia Commons")}
                <input
                  type="text"
                  autocomplete="off"
                  maxlength={2048}
                  placeholder="https://commons.wikimedia.org/wiki/File:…"
                  value={file()}
                  disabled={pending()}
                  onInput={(event) => setFile(event.currentTarget.value)}
                />
              </label>
              <button type="submit" disabled={pending() || !file().trim()}>
                {t(pending() ? "Importation du portrait…" : "Importer")}
              </button>
            </form>
            <Feedback persistent error message={error()} />
          </details>
        </Show>
      }
    >
      {(credit) => (
        <figure class="contributor-portrait">
          <Show when={props.image}>
            <img src={props.image} alt={props.name} />
          </Show>
          <Show when={props.loading}>
            <PageLoader result />
          </Show>
          <figcaption>
            <a href={credit().source} target="_blank" rel="noreferrer">
              {credit().title}
            </a>
            {" · "}
            {credit().author}
            {" · "}
            <a href={credit().license_url} target="_blank" rel="noreferrer">
              {credit().license}
            </a>
          </figcaption>
          <Feedback persistent error message={props.error || ""} />
        </figure>
      )}
    </Show>
  );
}
