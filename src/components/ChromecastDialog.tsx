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
            {t(
              "Dans Chrome sur cet ordinateur, ouvrez Caster… puis Sources → Caster l’écran et choisissez l’écran de Phémios.",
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
