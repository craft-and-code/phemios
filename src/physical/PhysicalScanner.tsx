import { For, Show, createEffect, createUniqueId } from "solid-js";
import type { createPhysicalScanner } from "./scanner";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import { validBarcode } from "./model";
import type { PhysicalCollectionModel } from "./controller";
export function PhysicalScanner(props: {
  model: PhysicalCollectionModel;
  scanner: ReturnType<typeof createPhysicalScanner>;
}) {
  const m = props.model,
    s = props.scanner;
  const helpId = createUniqueId();
  let input: HTMLInputElement | undefined;
  createEffect(() => {
    s.focus();
    queueMicrotask(() => input?.focus());
  });
  const identificationCode = () =>
    s.code().trim() || s.entries().find((row) => row.id === s.active())?.code || "";
  return (
    <section class="physical-scanner">
      <form
        aria-label={t("Scanner des objets")}
        onSubmit={(e) => {
          e.preventDefault();
          s.scan();
        }}
      >
        <label class="physical-field">
          <span>{t("Code-barres — douchette ou saisie")}</span>
          <input
            ref={(element) => {
              input = element;
            }}
            name="barcode"
            aria-describedby={helpId}
            type="text"
            inputmode="numeric"
            maxlength="64"
            value={s.code()}
            spellcheck={false}
            autocapitalize="none"
            autocomplete="off"
            enterkeyhint="search"
            onInput={(e) => s.setCode(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.isComposing) e.preventDefault();
            }}
          />
        </label>
        <div class="physical-inline">
          <Button type="submit" disabled={m.writing()}>
            {t("Ajouter le scan")}
          </Button>
          <Button
            busy={m.busy()}
            disabled={!validBarcode(identificationCode())}
            onClick={() => void m.identify(identificationCode())}
          >
            {t("Identifier sur MusicBrainz")}
          </Button>
        </div>
      </form>
      <p id={helpId}>
        {t(
          "Utilisez l’EAN/UPC imprimé sous le code-barres du CD (13 ou 12 chiffres). L’ASIN Amazon et le numéro de modèle ne conviennent pas.",
        )}{" "}
        {t("Douchette : mode clavier avec touche Entrée.")}
      </p>
      <Show when={m.identificationDone() && !m.candidates().length}>
        <p role="status">
          {t(
            "Aucune édition MusicBrainz trouvée pour {0}. Vous pouvez renseigner l’exemplaire manuellement.",
            m.identifiedBarcode(),
          )}
        </p>
      </Show>
      <Show when={s.message()}>
        <p role="status">{s.message()}</p>
      </Show>
      <ul class="physical-scan-queue">
        <For each={s.entries()}>
          {(entry) => (
            <li>
              <span>
                {entry.code}
                <Show when={entry.existing !== undefined}>
                  {" "}
                  · {t("Exemplaires déjà présents :")} {entry.existing}
                </Show>
              </span>
              <Show
                when={s.active() === entry.id}
                fallback={
                  <Button
                    disabled={m.busy() || m.draftDirty()}
                    onClick={() => void s.review(entry)}
                  >
                    {t("Traiter ce scan")}
                  </Button>
                }
              >
                <span>{t("Fiche ouverte")}</span>
              </Show>
              <Button
                aria-label={`${t("Retirer le scan")} ${entry.code}`}
                disabled={m.writing() || (s.active() === entry.id && m.draftDirty())}
                onClick={() => s.remove(entry.id)}
              >
                {t("Retirer")}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <div class="physical-candidates">
        <For each={m.candidates()}>
          {(c) => (
            <article>
              <strong>
                {c.artist} — {c.title}
              </strong>
              <p>
                {[c.formats.join(" + "), c.country, c.date, c.label, c.catalogue_number]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <Button disabled={m.draftDirty() || m.writing()} onClick={() => s.accept(c)}>
                {t("Utiliser cette édition")}
              </Button>
              <a href={c.source} target="_blank" rel="noopener noreferrer">
                MusicBrainz
              </a>
            </article>
          )}
        </For>
      </div>
    </section>
  );
}
