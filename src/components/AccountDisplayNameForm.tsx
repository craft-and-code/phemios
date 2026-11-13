import { createSignal, createUniqueId } from "solid-js";
import { t } from "../i18n";
import { errorMessage } from "../library/aede-availability";
import { accountNameMaximumLength } from "../library/account-preference-keys";
import { Feedback } from "./Feedback";

export function AccountDisplayNameForm(props: {
  value: string;
  save: (value: string) => Promise<void>;
}) {
  const id = createUniqueId();
  const [draft, setDraft] = createSignal<string>();
  const [pending, setPending] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [error, setError] = createSignal("");
  const value = () => draft() ?? props.value;

  async function submit() {
    if (pending()) return;
    setPending(true);
    setSaved(false);
    setError("");
    try {
      await props.save(value());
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
      <label for={`${id}-name`}>{t("Nom affiché")}</label>
      <input
        id={`${id}-name`}
        name="displayName"
        type="text"
        autocomplete="nickname"
        maxlength={accountNameMaximumLength}
        placeholder={t("Compte local")}
        aria-describedby={`${id}-hint`}
        value={value()}
        readOnly={pending()}
        onInput={(event) => {
          setDraft(event.currentTarget.value);
          setSaved(false);
          setError("");
        }}
      />
      <p class="muted" id={`${id}-hint`}>
        {t("Laissez le champ vide pour revenir au nom par défaut.")}
      </p>
      <div class="settings-actions">
        <button type="submit" disabled={pending()}>
          {t("Enregistrer")}
        </button>
        <p class="muted" role="status">
          {pending() ? t("Enregistrement…") : saved() ? t("Nom affiché enregistré.") : ""}
        </p>
      </div>
      <Feedback error message={error()} onClose={() => setError("")} />
    </form>
  );
}
