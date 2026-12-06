import { IconButton } from "../../packages/ui/IconButton";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { deviceKey, protocolNames } from "../network-audio/profiles";
import { networkAudioAddress } from "../network-audio/address";
import { Icon } from "./Icon";
import { createEffect, createSignal, on, Show } from "solid-js";
import type { createNetworkAudio } from "../network-audio/controller";
import type { SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import { t } from "../i18n";
import { ChoiceSelect } from "./ChoiceSelect";
import { ActionButton } from "./ActionButton";
import { RefreshButton } from "./RefreshButton";
import { Feedback } from "./Feedback";
/** The selected Aède engine serves originals or an explicitly selected float64 DSP rendition. */
export function NetworkAudioSettings(props: {
  castOnly?: boolean | undefined;
  audio: ReturnType<typeof createNetworkAudio>;
  source: SourceId;
  session: AccountSession | undefined;
  queueSize: number;
}) {
  const audio = props.audio;
  const automatic = () => networkAudioAddress(props.source, props.session?.server);
  const [editing, setEditing] = createSignal(false);
  const [bind, setBind] = createSignal(""),
    [endpoint, setEndpoint] = createSignal(""),
    [slim, setSlim] = createSignal(""),
    [trusted, setTrusted] = createSignal(false),
    [replace, setReplace] = createSignal(false);
  const devices = () =>
    bind().trim() === audio.discoveredBind()
      ? audio.devices().filter((row) => !props.castOnly || row.protocol === "googlecast")
      : [];
  const selected = () => devices().find((row) => deviceKey(row) === endpoint());
  const relevantRun = () =>
    (!props.castOnly || audio.runDevice()?.protocol === "googlecast") && audio.run();
  const [searched, setSearched] = createSignal(""),
    [searching, setSearching] = createSignal(false);

  createEffect(() => {
    endpoint();
    audio.observed();
    setTrusted(false);
    setReplace(false);
  });
  createEffect(
    on([() => props.source, () => props.session], () => {
      setBind(audio.discoveredBind() || automatic());
      setSearched("");
      setSearching(false);
      setEditing(false);
      setEndpoint("");
      setSlim("");
    }),
  );
  return (
    <section class="network-audio-settings">
      <div class="section-heading">
        <h3>{props.castOnly ? t("Diffuser la file audio") : t("Lecteurs réseau")}</h3>
        <RefreshButton
          identity={props.session}
          label={
            props.castOnly ? t("Rechercher des Chromecast") : t("Rechercher des lecteurs réseau")
          }
          busy={searching() && audio.busy()}
          disabled={
            !audio.enabled() || !bind().trim() || audio.active() || (audio.busy() && !searching())
          }
          onCancel={() => {
            if (searching()) audio.cancelRead();
            setSearching(false);
          }}
          onRefresh={async (_event, signal) => {
            const address = bind().trim();
            setSearched("");
            setSearching(true);
            await audio.discover(address, props.castOnly);
            if (signal.aborted) return;
            setSearching(false);
            if (!audio.error() && audio.discoveredBind() === address) setSearched(address);
          }}
        />
      </div>
      <Show
        when={!automatic() || editing()}
        fallback={
          <div class="network-audio-address">
            <small>
              {t("Adresse réseau")} · {bind()}
            </small>
            <IconButton
              class="icon-button quiet"
              title={t("Modifier l’adresse réseau")}
              label={t("Modifier l’adresse réseau")}
              disabled={audio.busy() || audio.active()}
              onClick={() => setEditing(true)}
              icon={<Icon name="edit" />}
            />
          </div>
        }
      >
        <label>
          {t("Adresse IPv4 locale de la machine Aède")}
          <input
            value={bind()}
            placeholder="192.168.1.10"
            disabled={audio.busy() || audio.active()}
            onInput={(event) => {
              setBind(event.currentTarget.value);
              setEndpoint("");
            }}
          />
        </label>
      </Show>
      <Show
        when={
          props.castOnly &&
          searched() &&
          searched() === bind().trim() &&
          !devices().length &&
          !audio.busy()
        }
      >
        <p role="status">{t("Aucun Chromecast trouvé sur le réseau d’Aède.")}</p>
      </Show>
      <ChoiceSelect
        label={t("Lecteur réseau")}
        value={
          audio.active() && relevantRun() && audio.runDevice()
            ? deviceKey(audio.runDevice()!)
            : endpoint()
        }
        disabled={audio.busy() || audio.active() || !devices().length}
        onChange={setEndpoint}
        options={[
          { value: "", label: t("Choisir un appareil") },
          ...devices().map((row) => ({
            value: deviceKey(row),
            label: `${row.name} · ${protocolNames[row.protocol]}`,
          })),
        ]}
      />
      <Show when={!props.castOnly}>
        <details class="network-audio-manual">
          <summary>{t("Ajouter un lecteur SlimProto")}</summary>
          <label>
            {t("Adresse IPv4 du lecteur")}
            <input
              value={slim()}
              placeholder="192.168.1.20"
              disabled={audio.busy() || audio.active()}
              onInput={(event) => setSlim(event.currentTarget.value)}
            />
          </label>
          <ActionButton
            icon="plus"
            disabled={
              !audio.enabled() || audio.busy() || audio.active() || !bind().trim() || !slim().trim()
            }
            onClick={() => void audio.addSlimproto(bind().trim(), slim().trim())}
          >
            {t("Ajouter le lecteur")}
          </ActionButton>
        </details>
      </Show>
      <Show when={selected()?.protocol === "googlecast"}>
        <ActionButton
          icon="integrity"
          disabled={audio.busy() || audio.active()}
          onClick={() => void audio.inspect(endpoint())}
        >
          {t("Inspecter le certificat Cast")}
        </ActionButton>
        <Show when={audio.observed()?.key === endpoint() ? audio.observed() : undefined}>
          {(value) => (
            <div class="network-audio-certificate">
              <code>{value().sha256}</code>
              <CheckboxRow
                checked={trusted()}
                disabled={audio.busy() || audio.active()}
                onChange={(event) => setTrusted(event.currentTarget.checked)}
              >
                {t("J’ai vérifié cette empreinte sur mon réseau de confiance.")}
              </CheckboxRow>
            </div>
          )}
        </Show>
      </Show>
      <Show when={["openhome", "googlecast"].includes(selected()?.protocol ?? "")}>
        <CheckboxRow
          checked={replace()}
          disabled={audio.busy() || audio.active()}
          onChange={(event) => setReplace(event.currentTarget.checked)}
        >
          {t("Autoriser le remplacement de la lecture ou de la liste existante")}
        </CheckboxRow>
      </Show>
      <Show when={selected()?.protocol === "slimproto"}>
        <p class="muted">
          {t(
            "Après le lancement, connectez le lecteur SlimProto à {0}:3483. La lecture attend sa connexion pendant une minute.",
            bind(),
          )}
        </p>
      </Show>
      <small>
        {props.castOnly
          ? t(
              "Choisissez de 1 à 64 pistes de la même bibliothèque. Le volume se règle sur le lecteur réseau.",
            )
          : t("Profils expérimentaux · compatibilité matérielle à vérifier.")}
      </small>
      <Show when={selected() || (audio.active() && relevantRun())}>
        <fieldset class="network-audio-processing">
          <legend>{t("Diffusion audio vers ce lecteur réseau")}</legend>
          <ChoiceSelect
            label={t("Traitement audio")}
            value={audio.processing()}
            disabled={audio.busy() || audio.active() || !audio.enabled()}
            onChange={audio.setProcessing}
            options={[
              { value: "original", label: t("Fichier original") },
              { value: "dsp", label: t("DSP 64 bits") },
            ]}
          />
          <small>
            {audio.processing() === "original"
              ? t(
                  "Fichier d’origine transmis directement, sans préparation WAV. Le lecteur peut appliquer ses propres traitements.",
                )
              : t("Profil DSP appliqué avant l’envoi. La préparation peut retarder le démarrage.")}
          </small>
        </fieldset>
      </Show>
      <div class="settings-actions">
        <ActionButton
          icon="play"
          title={t("Arrête la lecture locale et lance la liste sur le lecteur réseau.")}
          disabled={
            !audio.enabled() ||
            audio.busy() ||
            audio.active() ||
            !selected() ||
            (selected()?.protocol === "googlecast" && !trusted()) ||
            !props.queueSize
          }
          onClick={() =>
            void audio.start(bind().trim(), endpoint(), {
              replace: replace(),
              ...(trusted() && audio.observed() ? { pin: audio.observed()!.sha256 } : {}),
            })
          }
        >
          {t("Écouter sur le lecteur réseau")}
        </ActionButton>
        <ActionButton
          icon="stop"
          disabled={audio.busy() || !audio.active() || !relevantRun()}
          onClick={() => void audio.stop()}
        >
          {t("Arrêter le lecteur réseau")}
        </ActionButton>
      </div>
      <Show when={!audio.enabled()}>
        <p class="muted">{t("Un compte administrateur est nécessaire pour les sorties réseau.")}</p>
      </Show>
      <Show when={relevantRun()}>
        <p role="status">
          {audio.run()?.status === "stop_unconfirmed"
            ? t("Arrêt non confirmé par l’appareil.")
            : audio.run()?.status === "failed"
              ? t("La transmission réseau a échoué.")
              : audio.active()
                ? t("Transmission réseau en cours · arrêt disponible ici.")
                : t("Transmission réseau terminée.")}
        </p>
      </Show>
      <Feedback
        error
        title={t("Sorties réseau")}
        message={audio.error()}
        onClose={audio.clearError}
      />
    </section>
  );
}
