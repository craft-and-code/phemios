import { t } from "../i18n";
import { createEffect, createSignal, For, Show } from "solid-js";
import { ConfirmationDialog } from "../components/ConfirmationDialog";
import { PasswordInput } from "../components/PasswordInput";
import { Feedback } from "../components/Feedback";
import { columns, cellText } from "./model";
import type { createTagEditor } from "./controller";
/** Native modal owns the short-lived primary-password draft and displays one frozen review. */
export function TagReview(props: { editor: ReturnType<typeof createTagEditor> }) {
  const e = props.editor,
    [password, setPassword] = createSignal("");
  createEffect(() => {
    if (!e.review()) setPassword("");
  });
  return (
    <Show when={e.review()}>
      {(review) => (
        <ConfirmationDialog
          class="tag-editor-review"
          title={t("Vérifier avant d’écrire les tags")}
          description={t(
            "Les valeurs d’origine ont été relues dans les fichiers. Seules les différences ci-dessous seront écrites. Aède conserve les originaux et vérifie les données audio et vidéo.",
          )}
          confirmLabel={t("Enregistrer dans les fichiers")}
          busy={e.busy()}
          confirmDisabled={e.approval() && !password()}
          onCancel={() => e.cancelReview()}
          onConfirm={() => {
            const secret = password();
            setPassword("");
            void e.confirm(secret);
          }}
        >
          <Feedback persistent message={e.notice()} />
          <div class="tag-review-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("Fichier")}</th>
                  <th>{t("Champ")}</th>
                  <th>{t("Original")}</th>
                  <th>{t("Proposé")}</th>
                </tr>
              </thead>
              <tbody>
                <For each={review()}>
                  {(change) => (
                    <For each={Object.entries(change.fields)}>
                      {([key, values]) => (
                        <tr>
                          <td>
                            {e.rows().find((row) => row.reference === change.reference)?.file_name}
                          </td>
                          <th scope="row">
                            {t(columns.find((c) => c[0] === key)?.[1] ?? key.slice(6))}
                          </th>
                          <td>
                            <del>
                              {cellText(
                                key,
                                e.rows().find((row) => row.reference === change.reference)?.snapshot
                                  .fields[key],
                              ) || "—"}
                            </del>
                          </td>
                          <td>
                            <ins>{cellText(key, values) || t("Supprimer")}</ins>
                          </td>
                        </tr>
                      )}
                    </For>
                  )}
                </For>
              </tbody>
            </table>
          </div>
          <Show when={e.approval()}>
            <PasswordInput
              label={t("Mot de passe de l’administrateur principal")}
              value={password()}
              disabled={e.busy()}
              autocomplete="off"
              onInput={(event) => setPassword(event.currentTarget.value)}
            />
          </Show>
          <Feedback error persistent message={e.error()} />
        </ConfirmationDialog>
      )}
    </Show>
  );
}
