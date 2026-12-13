import { Feedback } from "./Feedback";
import { createSignal, createUniqueId, For, Show, onCleanup } from "solid-js";
import type {
  createPresentation,
  PresentationKind,
  PresentationContent,
} from "../presentation/controller";
import { t } from "../i18n";
import { ReceiverDialog } from "./ReceiverDialog";
import { ActionButton } from "./ActionButton";
import { RefreshButton } from "./RefreshButton";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { Icon } from "./Icon";
import "./PresentationDialog.css";
/** Explicit device selection controls the existing window share; closing the dialog does not stop it. */
export function PresentationDialog(props: {
  mode: PresentationKind;
  directAirplay?: boolean | undefined;
  share: ReturnType<typeof createPresentation>;
  onPresent: () => void | Promise<void>;
  onClose: () => void;
  onBegin?:
    ((replace: boolean, content: PresentationContent, airplayAac?: boolean) => void) | undefined;
}) {
  const trustId = createUniqueId(),
    replaceId = createUniqueId();
  const share = props.share,
    [replace, setReplace] = createSignal(false),
    [content, setContent] = createSignal<PresentationContent>(share.content()),
    [airplayAac, setAirplayAac] = createSignal(share.airplayAac());
  const modeId = createUniqueId(),
    pinId = createUniqueId();
  const [code, setCode] = createSignal("");
  onCleanup(() => setCode(""));
  const associate = async () => {
    const pin = code();
    setCode("");
    await share.pair(pin);
  };
  const status = () =>
    ({
      idle: "",
      discovering: t("Recherche des téléviseurs…"),
      inspecting: t("Vérification du téléviseur…"),
      pairing: t("Association au téléviseur…"),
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
      class="presentation-dialog"
      title={props.mode === "chromecast" ? "Chromecast" : "AirPlay"}
      onClose={() => {
        if (!share.active() && share.status() !== "error") void share.stop();
        props.onClose();
      }}
    >
      <div class="presentation-body">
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
          <ChoiceSelect
            label={t("Format audio")}
            value={airplayAac() ? "aac" : "alac"}
            options={[
              { value: "alac", label: t("ALAC sans perte") },
              { value: "aac", label: t("AAC compatible TV (avec perte)") },
            ]}
            disabled={share.busy()}
            onChange={(value) => setAirplayAac(value === "aac")}
          />
          <Show when={!props.directAirplay}>
            <p class="muted">
              {t(
                "Le sélecteur AirPlay d’Apple s’ouvrira dans Phémios pour choisir votre récepteur.",
              )}
            </p>
          </Show>
        </Show>
        <Show when={props.mode === "airplay" && props.directAirplay && !share.active()}>
          <section class="presentation-airplay">
            <div class="section-heading">
              <h3>{t("Récepteur AirPlay")}</h3>
              <RefreshButton
                busy={share.status() === "discovering"}
                disabled={share.busy() && share.status() !== "discovering"}
                onRefresh={() => void share.discover("airplay")}
                onCancel={share.stop}
              />
            </div>
            <ChoiceSelect
              label={t("Récepteur AirPlay")}
              value={share.selected()?.endpoint ?? ""}
              options={[
                { value: "", label: t("Choisir un récepteur"), disabled: true },
                ...share
                  .devices()
                  .map((device) => ({ value: device.endpoint, label: device.name })),
              ]}
              disabled={share.busy() || !share.devices().length}
              onChange={(endpoint) => {
                setCode("");
                const device = share.devices().find((row) => row.endpoint === endpoint);
                if (device) void share.select(device);
              }}
            />
            <Show when={!share.busy() && !share.devices().length}>
              <p class="muted">
                {t(
                  "Aucun récepteur AirPlay trouvé. Vérifiez le réseau local et l’activation d’AirPlay sur le téléviseur.",
                )}
              </p>
            </Show>
            <Show when={share.pairingRequired()}>
              <form
                class="presentation-pairing"
                onSubmit={(event) => {
                  event.preventDefault();
                  void associate();
                }}
              >
                <label for={pinId}>{t("Code affiché sur le téléviseur")}</label>
                <div class="presentation-pairing-controls">
                  <input
                    id={pinId}
                    type="password"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    pattern="[0-9]{4,8}"
                    maxlength={8}
                    required
                    value={code()}
                    disabled={share.busy()}
                    onInput={(event) => setCode(event.currentTarget.value)}
                  />
                  <ActionButton
                    type="submit"
                    icon="check"
                    busy={share.status() === "pairing"}
                    disabled={share.busy() || !/^\d{4,8}$/.test(code())}
                  >
                    {t("Associer")}
                  </ActionButton>
                </div>
              </form>
            </Show>
            <Show when={share.canForgetAirplay()}>
              <div class="presentation-pairing-controls">
                <Show when={share.paired()}>
                  <p role="status">
                    <Icon name="check" /> {t("Récepteur associé")}
                  </p>
                </Show>
                <ActionButton icon="trash" disabled={share.busy()} onClick={share.forgetAirplay}>
                  {t("Oublier l’association")}
                </ActionButton>
              </div>
            </Show>
          </section>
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
              onRefresh={() => void share.discover()}
              onCancel={share.stop}
            />
          </div>
          <ChoiceSelect
            label={t("Téléviseurs disponibles")}
            value={share.selected()?.endpoint ?? ""}
            options={[
              { value: "", label: t("Choisir un récepteur"), disabled: true },
              ...share.devices().map((device) => ({ value: device.endpoint, label: device.name })),
            ]}
            disabled={share.busy() || !share.devices().length}
            onChange={(endpoint) => {
              const device = share.devices().find((row) => row.endpoint === endpoint);
              if (device) {
                if (share.selected()?.endpoint !== endpoint) setReplace(false);
                void share.select(device);
              }
            }}
          />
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
        <Show when={share.active() && status()}>
          <p role="status">{status()}</p>
        </Show>
        <div class="presentation-actions">
          <Show
            when={share.active()}
            fallback={
              <ActionButton
                icon={props.mode === "airplay" ? "airplay" : "cast"}
                disabled={
                  share.busy() ||
                  (props.mode === "airplay" && props.directAirplay && !share.paired()) ||
                  (props.mode === "chromecast" && (!share.trusted() || !share.pin()))
                }
                onClick={() => {
                  props.onClose();
                  const useAac = props.mode === "airplay" && airplayAac();
                  if (props.onBegin) props.onBegin(replace(), content(), useAac);
                  else
                    void share.begin(
                      props.mode,
                      props.onPresent,
                      replace(),
                      undefined,
                      content(),
                      useAac,
                    );
                }}
              >
                {props.mode === "airplay" && content() === "audio"
                  ? t("Transmettre le son")
                  : t("Partager la vue Lecture")}
              </ActionButton>
            }
          >
            <Show
              when={
                share.kind() === "airplay" && ["playing", "connecting"].includes(share.status())
              }
            >
              <ActionButton icon="airplay" onClick={share.chooseAirplay}>
                {t("Choisir un autre téléviseur")}
              </ActionButton>
            </Show>
            <ActionButton
              icon="stop"
              disabled={share.status() === "stopping"}
              onClick={share.stopAndRetainReceiver}
            >
              {t("Arrêter le partage")}
            </ActionButton>
          </Show>
        </div>
        <Show when={!share.active() && status()}>
          <p role="status">{status()}</p>
        </Show>
        <Show when={share.error()}>
          {(error) => (
            <div class="presentation-diagnostic">
              <Feedback error title={t("Diffusion TV")} message={error()} />
            </div>
          )}
        </Show>
      </div>
    </ReceiverDialog>
  );
}
