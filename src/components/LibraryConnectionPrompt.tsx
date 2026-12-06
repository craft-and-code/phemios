import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";

/** Shared disconnected-library guidance; callers keep cached results and restoration states separate. */
export function LibraryConnectionPrompt(props: { onConfigure?: () => void }) {
  return (
    <div class="empty library-connection-prompt">
      <p>{t("Connectez votre serveur Aède pour synchroniser la bibliothèque.")}</p>
      <Button
        tone="primary"
        onClick={() => {
          if (props.onConfigure) props.onConfigure();
          else window.location.hash = "#/settings";
        }}
      >
        {t("Configurer la connexion")}
      </Button>
    </div>
  );
}
