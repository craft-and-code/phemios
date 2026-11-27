import { createSignal, createUniqueId, Show } from "solid-js";
import { t } from "../i18n";
import { errorMessage } from "../library/aede-availability";
import { accountNameMaximumLength } from "../library/account-preference-keys";
import { Feedback } from "./Feedback";
import { ActionButton } from "./ActionButton";
import { PasswordInput } from "./PasswordInput";

/** The default account is personalized and initialized from the same retained name field. */
export function AccountDisplayNameForm(props: {
  value: string;
  save: (value: string) => Promise<void>;
  initialize?: ((name: string, password: string) => Promise<void>) | undefined;
  disabled?: boolean | undefined;
}) {
  const id = createUniqueId();
  const [draft, setDraft] = createSignal<string>(),
    [password, setPassword] = createSignal("");
  const [pending, setPending] = createSignal(false),
    [saved, setSaved] = createSignal(false),
    [error, setError] = createSignal("");
  const value = () => draft() ?? props.value;
  let nameInput!: HTMLInputElement;
  async function submit() {
    if (pending() || props.disabled) return;
    const initialize = props.initialize,
      name = value().trim();
    if (
      initialize &&
      (!/^(?=.*[A-Za-z0-9])[A-Za-z0-9._-]{1,64}$/.test(name) ||
        name.toLowerCase() === "phemios-local")
    ) {
      setError(
        t(
          "Choisissez un nom de connexion de 1 à 64 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas.",
        ),
      );
      nameInput.focus();
      return;
    }
    setPending(true);
    setSaved(false);
    setError("");
    const secret = password();
    setPassword("");
    try {
      if (initialize) await initialize(name, secret);
      else await props.save(value());
      setDraft(undefined);
      setSaved(true);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      class="account-form account-name-form"
      method="post"
      aria-labelledby={id}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3 id={id}>{t("Personnaliser le compte local")}</h3>
      <div class="account-name-fields">
        <label for={`${id}-name`}>
          {t("Nom affiché")}
          <input
            ref={(element) => {
              nameInput = element;
            }}
            id={`${id}-name`}
            name={props.initialize ? "username" : "displayName"}
            type="text"
            autocomplete={props.initialize ? "username" : "nickname"}
            autocapitalize="none"
            autocorrect="off"
            spellcheck={false}
            maxlength={props.initialize ? 64 : accountNameMaximumLength}
            required={!!props.initialize}
            placeholder={props.initialize ? "" : t("Compte local")}
            aria-describedby={`${id}-hint`}
            value={value()}
            readOnly={pending() || props.disabled}
            onInput={(event) => {
              setDraft(event.currentTarget.value);
              setSaved(false);
              setError("");
            }}
          />
        </label>
        <Show when={props.initialize}>
          <PasswordInput
            label={t("Mot de passe")}
            id={`${id}-password`}
            name="new-password"
            autocomplete="new-password"
            required
            minlength={15}
            aria-describedby={`${id}-hint`}
            value={password()}
            disabled={pending() || props.disabled}
            onInput={(event) => setPassword(event.currentTarget.value)}
          />
        </Show>
      </div>
      <div class="settings-actions">
        <ActionButton
          type="submit"
          icon={props.initialize ? "lock" : "check"}
          busy={pending()}
          disabled={props.disabled}
        >
          {props.initialize ? t("Initialiser le compte") : t("Enregistrer")}
        </ActionButton>
        <p class="muted" role="status">
          {pending() ? t("Enregistrement…") : saved() ? t("Nom affiché enregistré.") : ""}
        </p>
      </div>
      <p class="muted" id={`${id}-hint`}>
        {props.initialize
          ? t(
              "Ce nom sert aussi d’identifiant de connexion (lettres sans accent, chiffres, . _ -). Mot de passe de 15 caractères minimum.",
            )
          : t("Laissez le champ vide pour revenir au nom par défaut.")}
      </p>
      <Feedback error message={error()} onClose={() => setError("")} />
    </form>
  );
}
