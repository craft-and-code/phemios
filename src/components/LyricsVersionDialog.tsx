import { createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../packages/ui/Button";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { t } from "../i18n";
import { trackDuration } from "../library/detail-format";
import type { LyricsVersion } from "../library/lyrics-versions";

export function LyricsVersionDialog(props: {
  versions: readonly LyricsVersion[];
  onChoose: (id: number) => void;
  onClose: () => void;
}) {
  const id = createUniqueId();
  let dialog!: HTMLDialogElement;
  const [selected, setSelected] = createSignal("");
  const choice = () => props.versions.find((row) => String(row.id) === selected());
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog lyrics-version-dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        onClose={props.onClose}
        // The portal can be owned by a clickable track row.
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={`${id}-title`}>{t("Choisir la version des paroles")}</h2>
        <p id={`${id}-hint`} class="muted">
          {t("Choisissez les paroles synchronisées qui correspondent à votre enregistrement.")}
        </p>
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const version = choice();
            if (version) props.onChoose(version.id);
          }}
        >
          <label>
            {t("Version LRCLIB")}
            <ChoiceSelect
              label={t("Version LRCLIB")}
              value={selected()}
              onChange={setSelected}
              options={[
                { value: "", label: t("Sélectionner une version") },
                ...props.versions.map((row, index) => ({
                  value: String(row.id),
                  label:
                    t(
                      "Version {0} · {1} · {2}",
                      index + 1,
                      trackDuration(row.duration_secs * 1000),
                      row.album || t("Édition inconnue"),
                    ) +
                    (row.first_cue_ms === undefined
                      ? ""
                      : ` · ${t("Première ligne à {0}", trackDuration(row.first_cue_ms))}`),
                })),
              ]}
            />
          </label>
          <div class="confirmation-actions">
            <Button type="button" onClick={() => dialog.close()}>
              {t("Annuler")}
            </Button>
            <Button type="submit" tone="primary" disabled={!choice()}>
              {t("Télécharger cette version")}
            </Button>
          </div>
        </form>
      </dialog>
    </Portal>
  );
}
