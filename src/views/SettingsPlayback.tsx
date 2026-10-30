import { PlaybackPresets } from "../components/PlaybackPresets";
import { DisplayAwakeSettings } from "../components/DisplayAwakeSettings";
import { ParametricEqualizerSettings } from "../components/ParametricEqualizerSettings";
import { defaultEqualizerSettings } from "../library/parametric-equalizer";
import { Feedback } from "../components/Feedback";
import { createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "../components/Icon";
import { connectHqPlayer, disconnectHqPlayer, isNative } from "../platform/desktop";
import {
  readHqPlayer,
  hqPlayerKey,
  defaultHqPlayer,
  type HqPlayerSettings,
} from "../library/hqplayer-settings";
import { useLibrary } from "../library/context";
/** Saving a machine endpoint never sends playback or modifies the external engine's queue. */
export function SettingsPlayback() {
  const library = useLibrary(),
    [value, setValue] = createSignal<HqPlayerSettings>({ ...defaultHqPlayer }),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  try {
    setValue(readHqPlayer(localStorage.getItem(hqPlayerKey)));
  } catch (failure) {
    setError(String(failure));
  }
  const update = (key: keyof HqPlayerSettings, next: string) =>
    setValue((old) => ({ ...old, [key]: key === "port" ? Number(next) : next }));
  async function save(test: boolean) {
    if (busy()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const settings = readHqPlayer(JSON.stringify(value()));
      localStorage.setItem(hqPlayerKey, JSON.stringify(settings));
      setMessage(t("Configuration enregistrée sur cet appareil."));
      if (test) {
        const reply = await connectHqPlayer(
          settings.host,
          settings.port,
          settings.from ? [{ from: settings.from, to: settings.to }] : [],
        );
        setMessage(t("HQPlayer connecté · {0} {1}", reply.product, reply.version));
        await library.player.discover();
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    setError("");
    try {
      await disconnectHqPlayer();
      setMessage(t("HQPlayer déconnecté."));
      await library.player.discover();
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DisplayAwakeSettings
        enabled={library.displayAwake.enabled()}
        disabled={!isNative()}
        error={library.displayAwake.error()}
        onChange={library.displayAwake.setEnabled}
      />
      <Show when={isNative()}>
        <section class="settings-card">
          <h2>{t("Transitions PCM")}</h2>
          <label>
            {t("Rampe des commandes (ms)")}
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={library.player.rampMs()}
              disabled={
                library.player.busy() ||
                library.player.isDop() ||
                library.player.device() === "@hqplayer"
              }
              onChange={async (event) => {
                const input = event.currentTarget;
                await library.player.chooseRampMs(input.valueAsNumber);
                input.value = String(library.player.rampMs());
              }}
            />
          </label>
          <p>
            {t(
              "5 ms par défaut ; de 0 à 100 ms. Zéro désactive la rampe. S’applique à la prochaine ouverture de sortie PCM, sans modifier les transitions naturelles entre pistes.",
            )}
          </p>
        </section>
        <section class="settings-card">
          <h2>{t("Conversion DSD vers PCM")}</h2>
          <label>
            {t("Fréquence du profil d’écoute")}
            <select
              value={library.player.dsdPcmRate()}
              disabled={
                library.player.busy() ||
                library.player.isCd() ||
                library.player.isDop() ||
                library.player.device() === "@hqplayer"
              }
              onChange={(event) =>
                void library.player.chooseDsdPcmRate(Number(event.currentTarget.value))
              }
            >
              <option value="88200">88,2 kHz</option>
              <option value="176400">176,4 kHz</option>
              <option value="352800">352,8 kHz</option>
            </select>
          </label>
          <p>
            {t(
              "88,2 kHz par défaut. S’applique aux prochains titres DSD préparés, avant l’adaptation à la sortie. Le filtre d’écoute à 30 kHz est conservé ; une fréquence supérieure ne garantit pas un meilleur son.",
            )}
          </p>
        </section>
        <section class="settings-card">
          <h2>{t("Compatibilité ALAC")}</h2>
          <label>
            <input
              type="checkbox"
              checked={library.player.assumeAlacLayout()}
              disabled={
                library.player.busy() ||
                library.player.isCd() ||
                library.player.isDop() ||
                library.player.device() === "@hqplayer"
              }
              onChange={(event) =>
                void library.player.chooseAssumeAlacLayout(event.currentTarget.checked)
              }
            />
            {t("Supposer l’ordre Apple lorsque la disposition des canaux manque")}
          </label>
          <p>
            {t(
              "Désactivé par défaut. Concerne les ALAC multicanaux et s’applique à la prochaine ouverture du titre. Les dispositions déclarées incohérentes restent refusées.",
            )}
          </p>
        </section>
        <section class="settings-card">
          <h2>{t("Traitements audio")}</h2>
          <p class="muted">
            {t(
              "Les réglages DSP s’appliquent aux prochains titres préparés. Sans effets, ils restent désactivés.",
            )}
          </p>
          <p class="muted">
            {t(
              "Les corrections positives réservent de la marge. Une préamplification positive peut toutefois provoquer un écrêtage.",
            )}
          </p>
          <Show when={isNative()}>
            <PlaybackPresets />
          </Show>
          <label>
            {t("Normalisation")}
            <select
              value={library.player.dsp().normalize}
              disabled={
                library.player.busy() ||
                library.player.policy() !== "dsp" ||
                library.player.isCd() ||
                library.player.device() === "@hqplayer"
              }
              onChange={(e) => {
                const normalize = e.currentTarget.value;
                if (normalize === "off" || normalize === "track" || normalize === "album")
                  void library.player.chooseDsp({ ...library.player.dsp(), normalize });
              }}
            >
              <option value="off">{t("Désactivée")}</option>
              <option value="track">{t("Par titre")}</option>
              <option value="album">{t("Par album")}</option>
            </select>
          </label>
          <For
            each={[
              { key: "bass" as const, label: "Graves" },
              { key: "treble" as const, label: "Aigus" },
              { key: "preamp" as const, label: "Préamplification" },
            ]}
          >
            {(item) => (
              <label>
                {t(item.label)} · {library.player.dsp()[item.key]} dB
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.5"
                  value={library.player.dsp()[item.key]}
                  disabled={
                    library.player.busy() ||
                    library.player.policy() !== "dsp" ||
                    library.player.isCd() ||
                    library.player.device() === "@hqplayer"
                  }
                  onChange={(e) =>
                    void library.player.chooseDsp({
                      ...library.player.dsp(),
                      [item.key]: Number(e.currentTarget.value),
                    })
                  }
                />
              </label>
            )}
          </For>
          <p class="muted">
            {t(
              "La protection, la convolution et le crossfeed s’appliquent à la prochaine ouverture de sortie. Relancez la lecture pour activer le nouveau profil.",
            )}
          </p>
          <Show
            when={
              library.player.state().dsp_processing_active &&
              library.player.state().preventive_headroom
            }
          >
            {(headroom) => (
              <p>
                {t(
                  "Marge préventive : {0} dB · {1}",
                  headroom().gain_db.toFixed(1),
                  headroom().measured
                    ? t("Analyse FlacCompagnon actuelle")
                    : t("Pic inconnu : réserve prudente"),
                )}
              </p>
            )}
          </Show>
          <Show
            when={
              library.player.state().dsp_processing_active &&
              (library.player.state().dsp_guarded_samples ?? 0) > 0
            }
          >
            <p role="alert">
              {t(
                "La garde finale a écrêté {0} échantillons. Réduisez le gain ou activez la protection true peak.",
                library.player.state().dsp_guarded_samples,
              )}
            </p>
          </Show>
          <ParametricEqualizerSettings
            value={library.player.dsp().equalizer ?? defaultEqualizerSettings()}
            disabled={
              library.player.busy() ||
              library.player.policy() !== "dsp" ||
              library.player.isCd() ||
              library.player.device() === "@hqplayer"
            }
            onChange={(equalizer) =>
              void library.player.chooseDsp({ ...library.player.dsp(), equalizer })
            }
          />
          <label>
            <input
              type="checkbox"
              checked={library.player.dsp().true_peak ?? false}
              disabled={
                library.player.busy() ||
                library.player.policy() !== "dsp" ||
                library.player.isCd() ||
                library.player.device() === "@hqplayer"
              }
              onChange={(e) =>
                void library.player.chooseDsp({
                  ...library.player.dsp(),
                  true_peak: e.currentTarget.checked,
                  ceiling_db: library.player.dsp().ceiling_db ?? -1,
                })
              }
            />
            {t("Protection true peak et marge préventive")}
          </label>
          <p class="muted">
            {t(
              "Une réserve interne supplémentaire de 0,5 dB couvre la détection et la vérification du plafond.",
            )}
          </p>
          <Show when={library.player.state().protection}>
            {(protection) => (
              <p class="muted">
                {t(
                  "Marge appliquée : {0} dB · réduction actuelle : {1} dB · maximum : {2} dB",
                  Math.round((protection().headroom_db ?? 0) * 10) / 10,
                  Math.round(protection().reduction_db * 10) / 10,
                  Math.round(protection().maximum_reduction_db * 10) / 10,
                )}{" "}
                ·{" "}
                {protection().measured
                  ? t("Crête issue des analyses FlacCompagnon.")
                  : t("Crête inconnue : marge prudente.")}
              </p>
            )}
          </Show>
          <label>
            {t("Plafond : {0} dBTP", library.player.dsp().ceiling_db ?? -1)}
            <input
              type="range"
              min="-24"
              max="-0.1"
              step="0.1"
              value={library.player.dsp().ceiling_db ?? -1}
              disabled={
                library.player.busy() ||
                library.player.policy() !== "dsp" ||
                !library.player.dsp().true_peak ||
                library.player.isCd() ||
                library.player.device() === "@hqplayer"
              }
              onChange={(e) =>
                void library.player.chooseDsp({
                  ...library.player.dsp(),
                  ceiling_db: Number(e.currentTarget.value),
                })
              }
            />
          </label>
          <label>
            {t("Crossfeed casque : {0} %", Math.round((library.player.dsp().crossfeed ?? 0) * 100))}
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={library.player.dsp().crossfeed ?? 0}
              disabled={
                library.player.busy() ||
                library.player.policy() !== "dsp" ||
                library.player.isCd() ||
                library.player.device() === "@hqplayer"
              }
              onChange={(e) =>
                void library.player.chooseDsp({
                  ...library.player.dsp(),
                  crossfeed: Number(e.currentTarget.value),
                })
              }
            />
          </label>
          <p>
            {library.player.state().convolution
              ? t(
                  "Réponse FIR : {0} coefficients · {1} Hz",
                  library.player.state().convolution?.frames,
                  library.player.state().convolution?.sample_rate,
                )
              : t("Aucune réponse impulsionnelle sélectionnée.")}
          </p>
          <div class="actions">
            <button
              type="button"
              disabled={
                library.player.busy() ||
                library.player.policy() !== "dsp" ||
                library.player.isCd() ||
                library.player.device() === "@hqplayer"
              }
              onClick={() => void library.player.importImpulse()}
            >
              {t("Charger une réponse WAV…")}
            </button>
            <button
              type="button"
              disabled={
                library.player.busy() ||
                library.player.policy() !== "dsp" ||
                !library.player.state().convolution
              }
              onClick={() => void library.player.clearImpulse()}
            >
              {t("Retirer la réponse")}
            </button>
          </div>
          <p class="muted">
            {t(
              "La réponse WAV reste locale à cette session. Son gain et sa fréquence sont conservés ; elle est adaptée à la fréquence de sortie avec une limite de 65 536 coefficients par canal.",
            )}
          </p>
        </section>
      </Show>
      <section class="settings-card">
        <h2>{t("Fondu entre les morceaux")}</h2>
        <label>
          {library.player.crossfade()
            ? t("Durée : {0} s", library.player.crossfade() / 1000)
            : t("Désactivé")}
          <input
            type="range"
            min="0"
            max="10000"
            step="500"
            value={library.player.crossfade()}
            disabled={
              library.player.busy() ||
              library.player.policy() !== "dsp" ||
              library.player.isCd() ||
              library.player.device() === "@hqplayer"
            }
            onInput={(event) =>
              void library.player.chooseCrossfade(Number(event.currentTarget.value))
            }
          />
        </label>
        <p class="muted">
          {t(
            "Le fondu mélange deux flux dans le mode DSP. Sans DSP et avec HQPlayer, il reste désactivé. La durée est réduite pour les morceaux courts ; les durées inconnues sont enchaînées sans fondu.",
          )}
        </p>
        <Feedback error message={library.player.error()} />
      </section>
      <section class="settings-card hqplayer-settings">
        <h2>HQPlayer</h2>
        <p>
          {t(
            "HQPlayer Desktop ou Embedded doit être installé séparément. Le calcul audio et le choix du DAC sont réalisés sur sa machine.",
          )}
        </p>
        <p>
          {t(
            "Activez le contrôle réseau dans HQPlayer. Les pistes doivent être accessibles depuis sa machine dans un dossier partagé ; aucune clé Aède ne lui est transmise.",
          )}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save(true);
          }}
        >
          <div class="settings-field-grid">
            <label>
              {t("Adresse HQPlayer")}
              <input
                value={value().host}
                onInput={(e) => update("host", e.currentTarget.value)}
                placeholder="localhost"
              />
            </label>
            <label>
              {t("Port de contrôle")}
              <input
                type="number"
                min="1"
                max="65535"
                value={value().port}
                onInput={(e) => update("port", e.currentTarget.value)}
              />
            </label>
          </div>
          <h3>{t("Correspondance des dossiers · facultative")}</h3>
          <div class="settings-field-grid">
            <label>
              {t("Dossier vu par Aède")}
              <input
                value={value().from}
                onInput={(e) => update("from", e.currentTarget.value)}
                placeholder="/music"
              />
            </label>
            <label>
              {t("Même dossier vu par HQPlayer")}
              <input
                value={value().to}
                onInput={(e) => update("to", e.currentTarget.value)}
                placeholder="/shared/music"
              />
            </label>
          </div>
          <div class="settings-actions">
            <button type="button" disabled={busy()} onClick={() => void save(false)}>
              <Icon name="check" />
              {t("Enregistrer")}
            </button>
            <button type="submit" disabled={busy() || !isNative()}>
              <Show when={busy()} fallback={<Icon name="settings" />}>
                <span class="spinner" />
              </Show>
              {t("Tester la connexion")}
            </button>
            <button
              type="button"
              disabled={busy() || !isNative()}
              onClick={() => void disconnect()}
            >
              <Icon name="disconnect" />
              {t("Déconnecter")}
            </button>
          </div>
        </form>
        <p class="muted">
          {t(
            "Sélectionnez ensuite HQPlayer dans Sortie et mode de lecture. Le changement entre HQPlayer et une sortie système arrête la lecture. Les effets DSP, le niveau audio et l'historique confirmé d'Aède ne sont pas disponibles pour cette sortie.",
          )}
        </p>
        <Show when={message()}>
          <Feedback message={message()} />
        </Show>
        <Show when={error()}>
          <Feedback error message={error()} onClose={() => setError("")} />
        </Show>
      </section>
    </>
  );
}
