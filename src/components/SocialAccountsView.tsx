import type { CloudinarySettings } from "../library/cloudinary";
import { createEffect, For, Show } from "solid-js";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
import { createSignal } from "solid-js";
import { Feedback } from "./Feedback";
/** Social authentication belongs to the user's system browser for this first integration. */
export function SocialAccountsView(props: {
  onOpen: (url: string) => Promise<void>;
  cloudinary?: CloudinarySettings | undefined;
  cloudinaryError?: string | undefined;
  onCloudinary?: ((value: CloudinarySettings | undefined) => void) | undefined;
}) {
  const [cloud, setCloud] = createSignal(""),
    [preset, setPreset] = createSignal("");
  createEffect(() => {
    setCloud(props.cloudinary?.cloud ?? "");
    setPreset(props.cloudinary?.preset ?? "");
  });
  const [error, setError] = createSignal("");
  return (
    <section class="settings-card">
      <h2>{t("Comptes sociaux")}</h2>
      <p>
        {t(
          "Les partages utilisent les comptes ouverts dans votre navigateur. Connectez-vous ou changez de compte directement sur le réseau social. Aucun identifiant ni mot de passe n’est conservé par Phémios.",
        )}
      </p>
      <div class="settings-actions">
        <For
          each={[
            ["X", "https://x.com/"],
            ["Facebook", "https://www.facebook.com/"],
            ["TikTok", "https://www.tiktok.com/"],
          ]}
        >
          {(row) => (
            <ActionButton
              icon="external"
              onClick={() => {
                setError("");
                void props.onOpen(row[1]!).catch((failure) => setError(String(failure)));
              }}
            >
              {t("Ouvrir {0}", row[0])}
            </ActionButton>
          )}
        </For>
      </div>
      <Feedback error persistent message={error()} />
      <Show when={props.onCloudinary}>
        <section class="cloudinary-settings">
          <h3>Cloudinary</h3>
          <p>
            {t(
              "Renseignez le Cloud name et un preset non signé limité aux images PNG. Aucune clé API ni aucun secret n’est nécessaire. L’envoi est manuel et rend la carte accessible par lien public.",
            )}
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              props.onCloudinary?.({ cloud: cloud().trim(), preset: preset().trim() });
            }}
          >
            <div class="cloudinary-fields">
              <label>
                Cloud name
                <input
                  autocomplete="off"
                  spellcheck={false}
                  value={cloud()}
                  onInput={(event) => setCloud(event.currentTarget.value)}
                />
              </label>
              <label>
                {t("Preset non signé")}
                <input
                  autocomplete="off"
                  spellcheck={false}
                  value={preset()}
                  onInput={(event) => setPreset(event.currentTarget.value)}
                />
              </label>
            </div>
            <div class="settings-actions">
              <ActionButton
                type="submit"
                icon="save"
                disabled={!cloud().trim() || !preset().trim()}
              >
                {t("Enregistrer")}
              </ActionButton>
              <ActionButton
                type="button"
                icon="close"
                disabled={!props.cloudinary}
                onClick={() => props.onCloudinary?.(undefined)}
              >
                {t("Retirer")}
              </ActionButton>
            </div>
          </form>
          <Feedback error persistent message={props.cloudinaryError ?? ""} />
        </section>
      </Show>
    </section>
  );
}
