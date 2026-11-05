import { InlineActionForm } from "./InlineActionForm";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
/** Controlled RSS acquisition form; account and transport admission stay with its caller. */
export function PodcastSubscribeForm(props: {
  mode?: "subscribe" | "preview";
  url: string;
  busy: boolean;
  disabled: boolean;
  onInput: (value: string) => void;
  onSubscribe: () => void;
}) {
  return (
    <InlineActionForm
      class="podcast-add"
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.disabled && !props.busy && props.url.trim()) props.onSubscribe();
      }}
    >
      <label>
        {t("Lien RSS ou Apple Podcasts")}
        <input
          type="url"
          required
          placeholder="https://podcasts.apple.com/…"
          value={props.url}
          disabled={props.disabled || props.busy}
          onInput={(event) => props.onInput(event.currentTarget.value)}
        />
      </label>
      <ActionButton
        type="submit"
        class="primary"
        icon={props.mode === "preview" ? "search" : "plus"}
        busy={props.busy}
        disabled={props.disabled || !props.url.trim()}
      >
        {props.mode === "preview" ? t("Consulter les épisodes") : t("S’abonner")}
      </ActionButton>
    </InlineActionForm>
  );
}
