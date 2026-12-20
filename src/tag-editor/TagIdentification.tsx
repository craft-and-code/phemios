import { createEffect, createSignal, Show } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import type { createTagEditor } from "./controller";
/** Explicit file, performance and edition choices feed the existing human-reviewed draft. */
export function TagIdentification(props: { editor: ReturnType<typeof createTagEditor> }) {
  const e = props.editor,
    id = e.identification;
  const [file, setFile] = createSignal("");
  const [error, setError] = createSignal("");
  const files = () =>
    e
      .rows()
      .filter(
        (r) =>
          e.selected().includes(r.reference) && /^(track|video):/.test(r.reference) && !r.readOnly,
      );
  createEffect(() => {
    e.identity();
    const rows = files();
    if (!rows.some((r) => r.reference === file())) {
      setFile(rows[0]?.reference ?? "");
      setError("");
    }
  });
  const chosen = () => id.analysis()?.reference === file();
  return (
    <details class="tag-identification">
      <summary>{t("Identifier par le son")}</summary>
      <div class="tag-batch-details">
        <p class="muted">
          {t(
            "Même sans tags : empreinte locale, correspondance AcoustID et choix de l’édition MusicBrainz. Aucun fichier audio n’est envoyé.",
          )}
        </p>
        <label>
          {t("Fichier à identifier")}
          <ChoiceSelect
            label={t("Fichier à identifier")}
            value={file()}
            options={files().map((r) => ({ value: r.reference, label: r.file_name }))}
            disabled={!e.writable() || !files().length}
            onChange={(value) => {
              id.reset();
              setFile(value);
              setError("");
            }}
          />
        </label>
        <Button
          busy={e.busy()}
          disabled={!e.writable() || !file()}
          onClick={() => {
            setError("");
            void id.analyze(file()).catch(() => {});
          }}
        >
          {t("Analyser le son")}
        </Button>
        <Show when={chosen() && id.analysis()!.matches.length}>
          <label>
            {t("Correspondance sonore")}
            <ChoiceSelect
              label={t("Correspondance sonore")}
              value={id.recording()}
              disabled={!e.writable()}
              options={[
                { value: "", label: t("Choisir une correspondance"), disabled: true },
                ...id.analysis()!.matches.map((m) => ({
                  value: m.id,
                  label: `${m.artist} · ${m.title} · ${t("Confiance : {0} %", Math.round(m.score * 100))}${m.album ? ` · ${m.album}` : ""}`,
                })),
              ]}
              onChange={(value) => void id.chooseRecording(value).catch(() => {})}
            />
          </label>
          <Show when={id.recording()}>
            <label>
              {t("Édition MusicBrainz")}
              <ChoiceSelect
                label={t("Édition MusicBrainz")}
                value={id.release()}
                disabled={!e.writable() || !id.editions().length}
                options={[
                  { value: "", label: t("Choisir une édition"), disabled: true },
                  ...id.editions().map((r) => ({
                    value: r.id,
                    label: [r.title, r.date, r.country, r.format, r.description, r.barcode]
                      .filter(Boolean)
                      .join(" · "),
                  })),
                ]}
                onChange={(value) => void id.chooseEdition(value).catch(() => {})}
              />
            </label>
            <Show when={id.next() !== null}>
              <Button
                disabled={!e.writable()}
                onClick={() => void id.moreEditions()?.catch(() => {})}
              >
                {t("Autres éditions")}
              </Button>
            </Show>
          </Show>
          <Show when={id.positions().length}>
            <label>
              {t("Position dans l’édition")}
              <ChoiceSelect
                label={t("Position dans l’édition")}
                value={id.position()}
                disabled={!e.writable()}
                options={[
                  { value: "", label: t("Choisir la position du titre"), disabled: true },
                  ...id.positions().map((p) => ({
                    value: `${p.disc}:${p.track}`,
                    label: t(
                      "Disque {0}, piste {1} · {2}",
                      p.disc,
                      p.track,
                      p.fields.title?.join("; ") ?? "",
                    ),
                  })),
                ]}
                onChange={id.choosePosition}
              />
            </label>
            <Button
              disabled={!e.writable() || !id.position()}
              onClick={() => {
                try {
                  id.propose();
                  setError("");
                } catch (failure) {
                  setError(failure instanceof Error ? failure.message : String(failure));
                }
              }}
            >
              {t("Proposer ces tags dans le tableau")}
            </Button>
          </Show>
        </Show>
        <Show when={id.resultReference() === file() && id.message()}>
          <p role="status">{id.message()}</p>
        </Show>
        <Feedback error persistent message={error()} />
        <small class="muted">
          {t(
            "Une empreinte identifie un enregistrement, pas une édition. Vérifiez le choix et les tags avant toute écriture.",
          )}
        </small>
      </div>
    </details>
  );
}
