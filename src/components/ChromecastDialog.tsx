import { Show, type JSX } from "solid-js";
import type { castPresentation } from "../platform/cast";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { ReceiverDialog } from "./ReceiverDialog";

export function ChromecastDialog(props: {
  presentation: ReturnType<typeof castPresentation>;
  onPresent: () => void;
  onClose: () => void;
  children?: JSX.Element;
}) {
  return (
    <ReceiverDialog title="Chromecast" onClose={props.onClose}>
      {props.children}
      <Show when={props.presentation}>
        <section>
          <h3>{t("Afficher la vue Lecture sur un téléviseur")}</h3>
          <p>
            {props.presentation === "tab"
              ? t(
                  "Dans le menu de Chrome, choisissez Caster… puis Sources → Caster l’onglet pour partager l’image et le son de cette page.",
                )
              : t(
                  "Dans Chrome sur cet ordinateur, ouvrez Caster… puis Sources → Caster l’écran et choisissez l’écran de Phémios. Pour partager aussi le son, ouvrez Phémios Web dans Chrome et castez son onglet.",
                )}
          </p>
          <ActionButton
            icon="maximize"
            onClick={() => {
              props.onClose();
              props.onPresent();
            }}
          >
            {t("Présenter la vue Lecture")}
          </ActionButton>
        </section>
      </Show>
    </ReceiverDialog>
  );
}
