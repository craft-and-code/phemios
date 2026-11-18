import { AlbumNormalizationSettingsView } from "../components/AlbumNormalizationSettingsView";
import { HqPlayerSettingsView } from "../components/HqPlayerSettingsView";
import { PlaybackCompatibilityView } from "../components/PlaybackCompatibilityView";
import { DisplayAwakeSettings } from "../components/DisplayAwakeSettings";
import { PlaybackMeterSettings } from "../components/PlaybackMeterSettings";
import { createSignal, Show } from "solid-js";
import { t } from "../i18n";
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
  const originalOutput = () => ["dop", "bit-perfect"].includes(library.player.policy());
  try {
    setValue(readHqPlayer(localStorage.getItem(hqPlayerKey)));
  } catch (failure) {
    setError(String(failure));
  }
  const update = (key: keyof HqPlayerSettings, next: string) =>
    setValue((old) => ({ ...old, [key]: key === "port" ? Number(next) : next }));
  async function save(test: boolean) {
    if (busy() || (test && !isNative())) return;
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
        await library.player.discover(true);
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    if (busy() || !isNative()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await disconnectHqPlayer();
      setMessage(t("HQPlayer déconnecté."));
      await library.player.discover(true);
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
        <PlaybackMeterSettings
          mode={library.playbackMeter.mode()}
          error={library.playbackMeter.error()}
          onChange={library.playbackMeter.choose}
        />
        <AlbumNormalizationSettingsView
          enabled={library.player.measureAlbumNormalization()}
          disabled={
            library.player.busy() ||
            library.player.isCd() ||
            originalOutput() ||
            library.player.device() === "@hqplayer"
          }
          onChange={(enabled) => void library.player.chooseMeasureAlbumNormalization(enabled)}
        />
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
                library.player.busy() || originalOutput() || library.player.device() === "@hqplayer"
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
        <PlaybackCompatibilityView
          rate={library.player.dsdPcmRate()}
          alac={library.player.assumeAlacLayout()}
          disabled={
            library.player.busy() ||
            library.player.isCd() ||
            originalOutput() ||
            library.player.device() === "@hqplayer"
          }
          onRate={(rate) => void library.player.chooseDsdPcmRate(rate)}
          onAlac={(enabled) => void library.player.chooseAssumeAlacLayout(enabled)}
        />
        <section class="settings-card">
          <h2>{t("Traitements audio")}</h2>
          <p>
            {t(
              "Tous les réglages DSP sont regroupés dans la vue Lecture, avec l’icône de potentiomètre : égalisation, AutoEq, casque, convolution et protection.",
            )}
          </p>
          <a href="#/playback">{t("Ouvrir la vue Lecture")}</a>
        </section>
      </Show>
      <HqPlayerSettingsView
        value={value()}
        busy={busy()}
        native={isNative()}
        message={message()}
        error={error()}
        onField={update}
        onSave={(test) => void save(test)}
        onDisconnect={() => void disconnect()}
        onClearError={() => setError("")}
      />
    </>
  );
}
