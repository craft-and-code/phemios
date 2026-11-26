import { Show } from "solid-js";
import { ApiKeyField } from "./ApiKeyField";
import { t } from "../i18n";
/** Existing secret-key lifecycle, with provider instructions and old-host refusal. */
export function DiscogsTokenField(
  props: Omit<Parameters<typeof ApiKeyField>[0], "label"> & { supported: boolean | undefined },
) {
  return (
    <div class="discogs-token-settings">
      <ApiKeyField
        {...props}
        label="Discogs"
        disabled={props.disabled || props.supported !== true}
      />
      <Show when={props.supported === false}>
        <p class="notice">
          {t("Mettez à jour puis redémarrez Phémios pour enregistrer le jeton Discogs.")}
        </p>
      </Show>
      <p class="muted">
        {t(
          "Dans Discogs → Paramètres → Développeurs, cliquez sur « Generate new token », puis collez le jeton personnel ici pour récupérer les logos de labels. La Consumer Key et le Consumer Secret ne conviennent pas à ce champ.",
        )}{" "}
        <a
          href="https://www.discogs.com/settings/developers"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("Obtenir un jeton Discogs")}
        </a>
      </p>
    </div>
  );
}
