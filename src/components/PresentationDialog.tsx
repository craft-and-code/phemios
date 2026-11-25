import { createSignal, createUniqueId, For, Show } from "solid-js";
import type {
  createPresentation,
  PresentationKind,
  PresentationContent,
} from "../presentation/controller";
import { t } from "../i18n";
import { ReceiverDialog } from "./ReceiverDialog";
import { ActionButton } from "./ActionButton";
import { RefreshButton } from "./RefreshButton";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { Icon } from "./Icon";
import { CopyTextButton } from "./CopyTextButton";
import "./PresentationDialog.css";
/** Explicit device selection controls the existing window share; closing the dialog does not stop it. */
export function PresentationDialog(props: {
  mode: PresentationKind;
  share: ReturnType<typeof createPresentation>;
  onPresent: () => void | Promise<void>;
  onClose: () => void;
  onBegin?: ((replace: boolean, content: PresentationContent) => void) | undefined;
  onCopy?: ((text: string) => Promise<void>) | undefined;
}) {
  const trustId = createUniqueId(),
    replaceId = createUniqueId();
  const share = props.share,
    [replace, setReplace] = createSignal(false),
    [content, setContent] = createSignal<PresentationContent>(share.content());
  const modeId = createUniqueId();
  const status = () =>
    ({
      idle: "",
      discovering: t("Recherche des téléviseurs…"),
      inspecting: t("Vérification du téléviseur…"),
      preparing: t("Préparation du partage…"),
      connecting: t("Connexion au téléviseur…"),
      playing:
        share.content() === "audio"
          ? t("Le son seul est partagé.")
          : t("La vue Lecture et son audio sont partagés."),
      stopping: t("Arrêt du partage…"),
      error: "",
    })[share.status()];
  return (
    <ReceiverDialog
      title={props.mode === "chromecast" ? "Chromecast" : "AirPlay"}
      onClose={props.onClose}
    >
      <p>
        {props.mode === "airplay"
          ? t("Transmettez le son seul ou la vue Lecture avec son audio sur votre téléviseur.")
          : t("Partagez la vue Lecture, ses vidéos et son audio sur votre téléviseur.")}
      </p>
      <Show when={props.mode === "airplay" && !share.active()}>
        <fieldset class="presentation-content" disabled={share.busy()}>
          <legend>{t("Contenu à transmettre")}</legend>
          <For
            each={
              [
                { value: "audio", label: t("Son seul") },
                { value: "video", label: t("Son et image · vue Lecture") },
              ] as const
            }
          >
            {(choice) => (
              <label>
                <input
                  type="radio"
                  name={modeId}
                  value={choice.value}
                  checked={content() === choice.value}
                  onChange={() => setContent(choice.value)}
                />
                {choice.label}
              </label>
            )}
          </For>
        </fieldset>
        <p class="muted">
          {t("Le sélecteur AirPlay d’Apple s’ouvrira dans Phémios pour choisir votre récepteur.")}
        </p>
      </Show>
      <small class="muted">
        {t("Le partage utilise un flux compressé avec quelques secondes de décalage.")}
      </small>
      <Show when={props.mode === "chromecast" && !share.active()}>
        <div class="section-heading">
          <h3>{t("Téléviseurs disponibles")}</h3>
          <RefreshButton
            busy={share.status() === "discovering"}
            disabled={share.busy() && share.status() !== "discovering"}
            onRefresh={share.discover}
            onCancel={share.stop}
          />
        </div>
        <ul class="presentation-devices">
          <For each={share.devices()}>
            {(device) => (
              <li>
                <button
                  type="button"
                  aria-pressed={share.selected()?.endpoint === device.endpoint}
                  disabled={share.busy()}
                  onClick={() => void share.select(device)}
                >
                  <Icon name="cast" />
                  <span>{device.name}</span>
                  <Show when={share.selected()?.endpoint === device.endpoint}>
                    <Icon name="check" />
                  </Show>
                </button>
              </li>
            )}
          </For>
        </ul>
        <Show when={!share.busy() && !share.devices().length}>
          <p class="muted">
            {t(
              "Aucun Chromecast trouvé. Vérifiez que le téléviseur et le Mac sont sur le même réseau.",
            )}
          </p>
        </Show>
        <Show when={share.pin()}>
          <CheckboxRow
            id={trustId}
            labelProps={{ for: trustId }}
            checked={share.trusted()}
            disabled={share.busy()}
            onChange={(e) => share.setTrusted(e.currentTarget.checked)}
          >
            {t("Je reconnais ce téléviseur sur mon réseau de confiance.")}
          </CheckboxRow>
          <details>
            <summary>{t("Identité du téléviseur")}</summary>
            <code class="presentation-pin">{share.pin()}</code>
          </details>
        </Show>
        <CheckboxRow
          id={replaceId}
          labelProps={{ for: replaceId }}
          checked={replace()}
          disabled={share.busy()}
          onChange={(e) => setReplace(e.currentTarget.checked)}
        >
          {t("Remplacer une lecture déjà présente sur ce téléviseur")}
        </CheckboxRow>
      </Show>
      <Show
        when={share.active()}
        fallback={
          <ActionButton
            icon={props.mode === "airplay" ? "airplay" : "cast"}
            disabled={
              share.busy() || (props.mode === "chromecast" && (!share.trusted() || !share.pin()))
            }
            onClick={() => {
              props.onClose();
              if (props.onBegin) props.onBegin(replace(), content());
              else void share.begin(props.mode, props.onPresent, replace(), undefined, content());
            }}
          >
            {props.mode === "airplay" && content() === "audio"
              ? t("Transmettre le son")
              : t("Partager la vue Lecture")}
          </ActionButton>
        }
      >
        <Show when={status()}>
          <p role="status">{status()}</p>
        </Show>
        <Show
          when={share.kind() === "airplay" && ["playing", "connecting"].includes(share.status())}
        >
          <ActionButton icon="airplay" onClick={share.chooseAirplay}>
            {t("Choisir un autre téléviseur")}
          </ActionButton>
        </Show>
        <ActionButton icon="stop" disabled={share.status() === "stopping"} onClick={share.stop}>
          {t("Arrêter le partage")}
        </ActionButton>
      </Show>
      <Show when={!share.active() && status()}>
        <p role="status">{status()}</p>
      </Show>
      <Show when={share.error()}>
        {(error) => (
          <div class="presentation-diagnostic">
            <p class="error presentation-error-text" role="alert">
              {error()}
            </p>
            <Show when={props.onCopy}>
              {(copy) => (
                <CopyTextButton text={error()} label={t("Copier le diagnostic")} onCopy={copy()} />
              )}
            </Show>
          </div>
        )}
      </Show>
    </ReceiverDialog>
  );
}
