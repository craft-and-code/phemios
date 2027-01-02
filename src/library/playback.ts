import { missingAlbumArtist } from "./album-credit";
import { createPlaybackAmbience } from "./playback-ambience";
import { createOutputProfiles } from "./output-profiles";
import { outputRoute, type ListeningPolicy } from "./output-profile-store";
import { hasCustomDspSettings } from "./playback-profile";
import { bindPlaybackClose, waitForPlaybackPause } from "./playback-close";
import { createQueueResume } from "./queue-resume";
import { capturePlaybackBookmark, type PlaybackBookmark } from "./playback-bookmark";
const noAudioOutputs: AudioOutput[] = [];
const originalPolicy = (value: string) => value === "dop" || value === "bit-perfect";
const physicalOutputId = (device: string) => device.replace(/^@(dop|integer)\//, "");
const outputMatchesPolicy = (policy: string, device: string) =>
  policy === "dop"
    ? device.startsWith("@dop/")
    : policy === "bit-perfect"
      ? device.startsWith("@integer/")
      : !device.startsWith("@dop/") && !device.startsWith("@integer/");
import { readAlbumVideos } from "./album-video";
import { albumVideoCount, albumVideoQueueRows } from "./album-video-model";
import { readPlaybackReference, supportsAlbumVisibility } from "./album-visibility";
import { readPlaybackProfile, writePlaybackProfile } from "./playback-profile";
import { cdReference, cdSelection, type CdDisc } from "../cd/model";
import { playbackToggleAction } from "../navigation/contextual-play";
import { interfacePreferences, interfaceProfileIdentity } from "./account-preferences";
import {
  audioPreferenceKey,
  defaultAudioPreferences,
  defaultDspSettings,
  parseDspSettings,
  parseNativeDspSettings,
  type DspSettings,
  parseAudioPreferences,
  type AudioPreferences,
} from "./audio-preferences";
import { announceSetting } from "./saved-settings";
import { t } from "../i18n";
import { batch, createMemo, createSignal, onCleanup, type Accessor } from "solid-js";
import {
  getRuntimeInfo,
  startCd,
  playbackAppend,
  playbackControl,
  playbackImportImpulse,
  playbackPresets,
  playbackProfile,
  playbackOutputs,
  playbackStart,
  playbackState,
  requestAede,
} from "../platform/desktop";
import {
  idlePlayback,
  parseOutputs,
  parsePlayback,
  type AudioOutput,
  type PlaybackState,
} from "./playback-state";
import type { AccountSession, Track } from "./server";
import { albumFromDetail, readAlbumDetail } from "./album-metadata";
import { createSeekProgress } from "./seek-progress";
import { createAudioSettingQueue } from "./audio-setting-queue";
import {
  playbackSelection,
  queueAdditionSelection,
  type PlayableSelection,
} from "./playback-selection";
import type { Artist, Album } from "./types";
import { referenceSource, type SourceId } from "./sources";
const message = (failure: unknown) =>
  failure instanceof Error ? failure.message : t("Lecture indisponible.");
/** Explicit playback owns one serialized poll; it never starts during offline browsing. */
export function createPlayback(
  ready: Accessor<boolean>,
  catalog?: () => { albums: readonly Album[]; artists: readonly Artist[] },
  beforeStart: () => void = () => {},
  sessionFor?: (reference: string) => AccountSession | undefined,
  availableFor?: (reference: string) => boolean,
  localCd?: {
    native: Accessor<boolean>;
    beforeClose?: () => Promise<void>;
    beforeOutput?: (current: () => boolean) => Promise<void>;
    deferAppend?: (rows: PlayableSelection[]) => number | undefined | Promise<number | undefined>;
    deferSelection?: (rows: PlayableSelection[], index: number, fadeIn?: boolean) => Promise<void>;
    repeatOverride?: () => "off" | "one" | undefined;
    allowed: Accessor<boolean>;
    resumeScope?: (source: SourceId) => string | undefined;
  },
) {
  const nativeReady = () => localCd?.native() === true;
  const ambience = createPlaybackAmbience();
  const outputReady = () => ready() || nativeReady();
  const isCd = () => state().source === "cd" || !!cdReference(selection()[0]?.reference ?? "");
  const [state, setState] = createSignal(idlePlayback),
    [inventory, setOutputs] = createSignal<AudioOutput[]>(),
    [discovering, setDiscovering] = createSignal(false),
    [device, setDevice] = createSignal(""),
    [selection, setSelection] = createSignal<PlayableSelection[]>([]),
    [retainedOrder, setRetainedOrder] = createSignal<readonly number[]>([]),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [appending, setAppending] = createSignal(false),
    [clearing, setClearing] = createSignal(false),
    [target, setTarget] = createSignal(""),
    [pendingReference, setPendingReference] = createSignal(""),
    [pendingSource, setPendingSource] = createSignal<SourceId>(),
    [remaining, setRemaining] = createSignal(false),
    [policy, setPolicy] = createSignal("without-effects");
  const [albumVideoQueue, setAlbumVideoQueue] = createSignal<{
    reference: string;
    queueId: number;
    owner: AccountSession;
    rows: readonly PlayableSelection[];
  }>();
  const albumVideoContinuation = createMemo<ReturnType<typeof albumVideoQueue>>((previous) => {
    const queued = albumVideoQueue();
    const current = state();
    if (
      queued &&
      // A pending audio command can delay the handoff, but must not close a mounted video.
      (previous === queued || !busy()) &&
      current.status === "ended" &&
      current.queue_id === queued.queueId &&
      selection() === queued.rows &&
      current.queue.length === queued.rows.length &&
      current.queue.at(-1) === current.index &&
      sessionFor?.(queued.reference) === queued.owner
    )
      return queued;
  });
  const outputs = () => inventory() ?? noAudioOutputs;
  const outputAvailable = (id: string) =>
    !id || inventory() === undefined || outputs().some((output) => output.id === id);
  const outputUnavailable = createMemo(() => !outputAvailable(device()));
  const [discTarget, setDiscTarget] = createSignal<CdDisc>();
  const [audio, setAudio] = createSignal<AudioPreferences>({ ...defaultAudioPreferences });
  const [dsp, setDsp] = createSignal<DspSettings>({ ...defaultDspSettings });
  const [assumeAlacLayout, setAssumeAlacLayout] = createSignal(false);
  const [measureAlbumNormalization, setMeasureAlbumNormalization] = createSignal(false);
  const [dsdPcmRate, setDsdPcmRate] = createSignal(88200);
  const [rampMs, setRampMs] = createSignal(5);
  const [crossfade, setCrossfade] = createSignal(defaultAudioPreferences.crossfadeMs);
  // Browser gain is accepted locally but still needs applying to a resumed native output.
  let pendingOutputGain: number | undefined;
  let audibleVolume = 0.5,
    volumeRevision = 0,
    volumeLifetime = 0,
    appliedDsp = { ...defaultDspSettings },
    appliedCrossfade = defaultAudioPreferences.crossfadeMs,
    appliedRepeat = defaultAudioPreferences.repeat;
  let outputProfiles: ReturnType<typeof createOutputProfiles> | undefined;
  const [appliedProfile, setAppliedProfile] = createSignal<string | null>(null);
  let routingIntent = 0;
  let dspIntent = 0,
    audioPreferenceRevision = 0;
  const [equalizerRevision, setEqualizerRevision] = createSignal(0);
  const retireEqualizer = () => setEqualizerRevision((value) => value + 1);
  function restoreProfile() {
    try {
      setAppliedProfile(readPlaybackProfile());
    } catch (failure) {
      setAppliedProfile(null);
      setError(message(failure));
    }
  }

  function restoreNativeChoices(preferences: AudioPreferences = audio()) {
    setAssumeAlacLayout(preferences.assumeAlacLayout ?? false);
    setMeasureAlbumNormalization(preferences.measureAlbumNormalization ?? false);
    setDsdPcmRate(preferences.dsdPcmRate ?? 88200);
    setRampMs(preferences.rampMs ?? 5);
  }
  function restoreAudio() {
    audioPreferenceRevision++;
    dspIntent++;
    let next: AudioPreferences;
    try {
      next = parseAudioPreferences(interfacePreferences.getItem(audioPreferenceKey));
    } catch (failure) {
      // Preserve unreadable storage while neutralizing the complete previous-owner profile.
      next = { ...defaultAudioPreferences };
      setError(message(failure));
    }
    setAudio(next);
    restoreNativeChoices(next);
    restoreProfile();
    appliedDsp = next.dsp ?? { ...defaultDspSettings };
    setDsp(appliedDsp);
    retireEqualizer();
    appliedRepeat = next.repeat;
    appliedCrossfade = next.crossfadeMs;
    setCrossfade(appliedCrossfade);
    if (!originalPolicy(policy())) setPolicy(next.policy);
    pendingOutputGain = undefined;
    volumeRevision++;
    setState((current) => ({ ...current, volume: next.volume }));
    audibleVolume = next.volume > 0 ? next.volume : 0.5;
    outputProfiles?.reload();
    restoreOutputChoice();
  }
  function restoreOutputChoice() {
    const last = outputProfiles?.last();
    if (last && ["idle", "ended", "error"].includes(state().status)) {
      setDevice(last.device);
      setPolicy(last.policy);
    }
  }
  restoreAudio();
  function saveAudio(next: AudioPreferences) {
    const raw = JSON.stringify(next);
    parseAudioPreferences(raw);
    interfacePreferences.setItem(audioPreferenceKey, raw);
    setAudio(next);
    announceSetting(audioPreferenceKey, raw);
  }
  async function configureAudio(epoch: number) {
    if (device() === "@hqplayer") return;
    await writeCrossfade.settled();
    if (epoch !== generation) return;
    if (originalPolicy(policy())) {
      await playbackControl("repeat", localCd?.repeatOverride?.() ?? appliedRepeat);
      if (epoch !== generation) return;
      if (policy() === "dop") await playbackControl("mute", dopSilence());
      return;
    }
    if (nativeReady()) {
      await writeRamp.settled();
      if (epoch !== generation) return;
      await playbackControl("ramp_ms", audio().rampMs ?? 5);
      if (epoch !== generation) return;
    }
    if (nativeReady() && !isCd()) {
      await writeDsp.settled();
      if (epoch !== generation) return;
      await ambience.prepare();
      if (epoch !== generation) return;
      await writeAlacLayout.settled();
      if (epoch !== generation) return;
      await writeDsdRate.settled();
      if (epoch !== generation) return;
      await playbackControl("assume_alac_layout", audio().assumeAlacLayout ?? false);
      if (epoch !== generation) return;
      await playbackControl("dsd_pcm_rate", audio().dsdPcmRate ?? 88200);
      if (epoch !== generation) return;
      await writeAlbumMeasurement.settled();
      if (epoch !== generation) return;
      await playbackControl(
        "measure_album_normalization",
        audio().measureAlbumNormalization ?? false,
      );
      if (epoch !== generation) return;
      // A new owner restores a complete intent; absent resources must not survive a merge.
      const profile = appliedProfile() === null ? appliedDsp : await readProfile();
      if (epoch !== generation) return;
      await playbackControl("dsp_profile", profile);
      if (epoch !== generation) return;
    }
    await playbackControl("crossfade", appliedCrossfade);
    if (epoch !== generation) return;
    await playbackControl("repeat", localCd?.repeatOverride?.() ?? appliedRepeat);
    if (epoch !== generation) return;
    await applyOutputGain(epoch);
  }
  function dopSilence() {
    const current = state();
    return pendingOutputGain === undefined
      ? current.volume === 0 || current.dop_muted === true
      : pendingOutputGain === 0;
  }
  const muted = () =>
    policy() === "dop" ? dopSilence() : policy() !== "bit-perfect" && state().volume === 0;
  async function applyOutputGain(epoch: number) {
    // Startup and resume must both apply the latest admitted gain before audio begins.
    while (epoch === generation) {
      await writeVolume.settled();
      if (epoch !== generation) return;
      const revision = volumeRevision;
      await playbackControl("volume", pendingOutputGain ?? state().volume);
      if (epoch !== generation) return;
      await writeVolume.settled();
      if (revision === volumeRevision) {
        pendingOutputGain = undefined;
        return;
      }
    }
  }
  const audioSettingScope = () => ({
    lifetime,
    profile: interfaceProfileIdentity(),
    revision: audioPreferenceRevision,
  });
  const volumeSettingScope = () => ({
    lifetime: volumeLifetime,
    profile: interfaceProfileIdentity(),
  });
  let requestedVolume: (ReturnType<typeof volumeSettingScope> & { value: number }) | undefined;
  const writeCrossfade = createAudioSettingQueue(
    audioSettingScope,
    async (ms, current, pending) => {
      try {
        if (ready() && device() !== "@hqplayer") await playbackControl("crossfade", ms);
        if (current()) {
          appliedCrossfade = ms;
          saveAudio({ ...audio(), crossfadeMs: ms });
        }
      } catch (failure) {
        if (current() && !pending()) {
          setCrossfade(appliedCrossfade);
          setError(message(failure));
        }
      }
    },
  );
  type ProfileEdit = { draft: string; baseline: string; rate: number };
  type QuickEdit = { settings: DspSettings; baseline: DspSettings };
  const writeDsp = createAudioSettingQueue<QuickEdit | string | ProfileEdit>(
    audioSettingScope,
    async (incoming, current, pending) => {
      const quick = typeof incoming !== "string" && "settings" in incoming;
      // A queued quick control must not restore fields acknowledged by an earlier EQ/preset.
      const choice: DspSettings | string | ProfileEdit = quick
        ? incoming.baseline !== appliedDsp && appliedProfile() !== null
          ? {
              draft: JSON.stringify(incoming.settings),
              baseline: JSON.stringify(incoming.baseline),
              rate: state().sample_rate || 48000,
            }
          : incoming.settings
        : incoming;
      try {
        let settings: DspSettings;
        let document: string | null = null;
        const canApply =
          (ready() ||
            isCd() ||
            typeof choice === "string" ||
            "draft" in choice ||
            appliedProfile() !== null) &&
          nativeReady() &&
          device() !== "@hqplayer" &&
          !originalPolicy(policy());
        if (typeof choice === "string" || "draft" in choice) {
          if (!canApply)
            throw Error(t("Le profil DSP ne peut pas être appliqué dans cette sortie."));
          let projected: unknown;
          if (typeof choice === "string") document = choice;
          else {
            const reply = JSON.parse(
              await playbackProfile(
                appliedProfile() ?? JSON.stringify(appliedDsp),
                null,
                null,
                JSON.stringify({
                  action: "apply_edit",
                  sample_rate: choice.rate,
                  base: JSON.parse(choice.baseline),
                  draft: JSON.parse(choice.draft),
                }),
              ),
            );
            if (!current()) return;
            document = JSON.stringify(reply.profile);
            projected = reply.settings;
          }
          await playbackControl("dsp_profile", document);
          if (!current()) return;
          if (typeof choice === "string") {
            const response = (await playbackState()) as { dsp_settings: unknown };
            if (!current()) return;
            projected = response.dsp_settings;
          }
          settings = parseNativeDspSettings(projected);
        } else {
          settings = choice;
          if (canApply) {
            if (appliedProfile()) {
              document = await playbackProfile(JSON.stringify(settings), appliedProfile());
              if (!current()) return;
              await playbackControl("dsp_profile", document);
            } else await playbackControl("dsp_settings", settings);
            if (!current()) return;
          }
        }
        if (current()) {
          appliedDsp = settings;
          setAppliedProfile(document);
          if (quick || typeof choice === "string" || !("draft" in choice)) retireEqualizer();
          if (!pending()) setDsp(settings);
          writePlaybackProfile(document);
          saveAudio({ ...audio(), dsp: settings });
        }
      } catch (failure) {
        if (current() && !pending()) {
          setDsp(appliedDsp);
          setError(message(failure));
          if (!quick && (typeof choice === "string" || "draft" in choice)) throw failure;
        }
      }
    },
  );
  const writeRamp = createAudioSettingQueue<number>(
    audioSettingScope,
    async (ms, current, pending) => {
      try {
        if (ready() && nativeReady() && device() !== "@hqplayer" && !originalPolicy(policy()))
          await playbackControl("ramp_ms", ms);
        if (current()) {
          saveAudio({ ...audio(), rampMs: ms });
          if (!pending()) setRampMs(ms);
        }
      } catch (failure) {
        if (current() && !pending()) {
          setRampMs(audio().rampMs ?? 5);
          setError(message(failure));
        }
      }
    },
  );
  async function chooseRampMs(ms: number) {
    if (busy() || !nativeReady() || originalPolicy(policy()) || device() === "@hqplayer") return;
    if (!Number.isInteger(ms) || ms < 0 || ms > 100) {
      setError(t("Durée de rampe PCM invalide."));
      return;
    }
    setError("");
    setRampMs(ms);
    await writeRamp(ms);
  }
  const writeDsdRate = createAudioSettingQueue<number>(
    audioSettingScope,
    async (rate, current, pending) => {
      try {
        if (
          ready() &&
          nativeReady() &&
          device() !== "@hqplayer" &&
          !isCd() &&
          !originalPolicy(policy())
        )
          await playbackControl("dsd_pcm_rate", rate);
        if (current()) {
          saveAudio({ ...audio(), dsdPcmRate: rate });
          if (!pending()) setDsdPcmRate(rate);
        }
      } catch (failure) {
        if (current() && !pending()) {
          setDsdPcmRate(audio().dsdPcmRate ?? 88200);
          setError(message(failure));
        }
      }
    },
  );
  async function chooseDsdPcmRate(rate: number) {
    if (busy() || !nativeReady() || isCd() || originalPolicy(policy()) || device() === "@hqplayer")
      return;
    if (![88200, 176400, 352800].includes(rate)) {
      setError(t("Fréquence PCM DSD invalide."));
      return;
    }
    setError("");
    setDsdPcmRate(rate);
    await writeDsdRate(rate);
  }
  const writeAlbumMeasurement = createAudioSettingQueue<boolean>(
    audioSettingScope,
    async (enabled, current, pending) => {
      try {
        if (
          ready() &&
          nativeReady() &&
          device() !== "@hqplayer" &&
          !isCd() &&
          !originalPolicy(policy())
        )
          await playbackControl("measure_album_normalization", enabled);
        if (current()) {
          saveAudio({ ...audio(), measureAlbumNormalization: enabled });
          if (!pending()) setMeasureAlbumNormalization(enabled);
        }
      } catch (failure) {
        if (current() && !pending()) {
          setMeasureAlbumNormalization(audio().measureAlbumNormalization ?? false);
          setError(message(failure));
        }
      }
    },
  );
  async function chooseMeasureAlbumNormalization(enabled: boolean) {
    if (busy() || !nativeReady() || isCd() || originalPolicy(policy()) || device() === "@hqplayer")
      return;
    setError("");
    setMeasureAlbumNormalization(enabled);
    await writeAlbumMeasurement(enabled);
  }
  const writeAlacLayout = createAudioSettingQueue<boolean>(
    audioSettingScope,
    async (enabled, current, pending) => {
      try {
        if (
          ready() &&
          nativeReady() &&
          device() !== "@hqplayer" &&
          !isCd() &&
          !originalPolicy(policy())
        )
          await playbackControl("assume_alac_layout", enabled);
        if (current()) {
          saveAudio({ ...audio(), assumeAlacLayout: enabled });
          if (!pending()) setAssumeAlacLayout(enabled);
        }
      } catch (failure) {
        if (current() && !pending()) {
          setAssumeAlacLayout(audio().assumeAlacLayout ?? false);
          setError(message(failure));
        }
      }
    },
  );
  async function chooseAssumeAlacLayout(enabled: boolean) {
    if (busy() || !nativeReady() || isCd() || originalPolicy(policy()) || device() === "@hqplayer")
      return;
    setError("");
    setAssumeAlacLayout(enabled);
    await writeAlacLayout(enabled);
  }
  async function chooseDsp(next: DspSettings) {
    if (busy() || !nativeReady() || originalPolicy(policy()) || device() === "@hqplayer") return;
    try {
      setError("");
      const valid = parseDspSettings(next);
      dspIntent++;
      retireEqualizer();
      setDsp(valid);
      await writeDsp({ settings: valid, baseline: appliedDsp });
    } catch (failure) {
      setError(message(failure));
    }
  }
  async function resetDsp() {
    const captured = generation,
      scope = interfaceProfileIdentity();
    try {
      await chooseProfile(JSON.stringify(defaultDspSettings));
      if (captured === generation && scope === interfaceProfileIdentity()) await chooseCrossfade(0);
    } catch (failure) {
      if (captured === generation && scope === interfaceProfileIdentity())
        setError(message(failure));
    }
  }
  async function readProfile() {
    const captured = generation,
      scope = interfaceProfileIdentity();
    await writeDsp.settled();
    const intent = dspIntent,
      preferences = audioPreferenceRevision;
    // Inspect this owner's retained intent, not a native profile left by a previous owner.
    const retained = appliedProfile();
    const document =
      retained === null
        ? await playbackProfile(JSON.stringify(appliedDsp))
        : await playbackProfile(JSON.stringify(appliedDsp), retained);
    if (
      captured !== generation ||
      scope !== interfaceProfileIdentity() ||
      intent !== dspIntent ||
      preferences !== audioPreferenceRevision
    )
      throw Error(t("La sortie audio a changé."));
    if (retained !== null) {
      setAppliedProfile(document);
      writePlaybackProfile(document);
    }
    return document;
  }
  async function retainNativeProfile() {
    const captured = generation,
      scope = interfaceProfileIdentity(),
      intent = dspIntent;
    await writeDsp.settled();
    const document = await playbackProfile();
    if (captured !== generation || scope !== interfaceProfileIdentity() || intent !== dspIntent)
      return;
    setAppliedProfile(document);
    writePlaybackProfile(document);
  }
  async function chooseProfile(document: string) {
    if (busy() || !nativeReady() || policy() !== "dsp" || device() === "@hqplayer")
      throw Error(t("Le profil DSP ne peut pas être appliqué dans cette sortie."));
    const intent = ++dspIntent;
    retireEqualizer();
    const captured = generation,
      scope = interfaceProfileIdentity();
    const canonical = await playbackProfile(document);
    await writeDsp.settled();
    if (intent !== dspIntent || captured !== generation || scope !== interfaceProfileIdentity())
      throw Error(t("La sortie audio a changé."));
    setError("");
    await writeDsp(canonical);
  }
  /** Aède rebases only edited fields; live EQ acknowledgements keep their own editor mounted. */
  async function chooseProfileEdit(draft: string, baseline: string, rate = 48000) {
    if (busy() || !nativeReady() || policy() !== "dsp" || device() === "@hqplayer")
      throw Error(t("Le profil DSP ne peut pas être appliqué dans cette sortie."));
    const intent = ++dspIntent,
      captured = generation,
      owner = interfaceProfileIdentity(),
      preferences = audioPreferenceRevision;
    await writeDsp.settled();
    if (
      intent !== dspIntent ||
      captured !== generation ||
      owner !== interfaceProfileIdentity() ||
      preferences !== audioPreferenceRevision
    )
      throw Error(t("La sortie audio a changé."));
    setError("");
    await writeDsp({ draft, baseline, rate });
  }
  async function importImpulse() {
    if (busy() || !nativeReady() || policy() !== "dsp" || device() === "@hqplayer") return;
    const captured = generation,
      scope = interfaceProfileIdentity(),
      intent = ++dspIntent;
    retireEqualizer();
    setError("");
    setBusy(true);
    try {
      await writeDsp.settled();
      if (captured !== generation || scope !== interfaceProfileIdentity() || intent !== dspIntent)
        return;
      const value = await playbackImportImpulse();
      if (
        captured !== generation ||
        scope !== interfaceProfileIdentity() ||
        intent !== dspIntent ||
        !value
      )
        return;
      await retainNativeProfile();
      await refresh(captured);
    } catch (failure) {
      if (captured === generation && scope === interfaceProfileIdentity())
        setError(message(failure));
    } finally {
      if (captured === generation && scope === interfaceProfileIdentity()) setBusy(false);
    }
  }
  async function clearImpulse() {
    if (busy() || !nativeReady() || policy() !== "dsp" || device() === "@hqplayer") return;
    const captured = generation,
      scope = interfaceProfileIdentity(),
      intent = ++dspIntent;
    retireEqualizer();
    setError("");
    setBusy(true);
    try {
      await writeDsp.settled();
      if (captured !== generation || scope !== interfaceProfileIdentity() || intent !== dspIntent)
        return;
      await playbackControl("convolution_clear", null);
      if (captured === generation && scope === interfaceProfileIdentity() && intent === dspIntent) {
        await retainNativeProfile();
        await refresh(captured);
      }
    } catch (failure) {
      if (captured === generation && scope === interfaceProfileIdentity())
        setError(message(failure));
    } finally {
      if (captured === generation && scope === interfaceProfileIdentity()) setBusy(false);
    }
  }
  async function chooseCrossfade(ms: number) {
    if (busy()) return;
    try {
      parseAudioPreferences(JSON.stringify({ ...audio(), crossfadeMs: ms }));
    } catch (failure) {
      setError(message(failure));
      return;
    }
    setError("");
    setCrossfade(ms);
    // Hot policy writes retain polling/focus and coalesce only not-yet-sent choices.
    await writeCrossfade(ms);
  }
  const progress = createSeekProgress(
    state,
    (position) => playbackControl("seek", position),
    setError,
  );
  let preferenceKey = "";
  function identify(key: string) {
    preferenceKey = `phemios.playback-time:${key}`;
    try {
      setRemaining(localStorage.getItem(preferenceKey) === "remaining");
    } catch {
      setError(t("Préférence de durée indisponible."));
    }
  }
  function toggleTime() {
    const next = !remaining();
    setRemaining(next);
    if (preferenceKey)
      try {
        localStorage.setItem(preferenceKey, next ? "remaining" : "duration");
        interfacePreferences.setItem("phemios.duration", JSON.stringify(next));
        announceSetting("phemios.duration", JSON.stringify(next));
      } catch {
        setError(t("Préférence de durée non mémorisée."));
      }
  }
  async function choosePolicy(value: string) {
    if (
      !["without-effects", "dsp", "dop", "bit-perfect"].includes(value) ||
      busy() ||
      value === policy()
    )
      return;
    routingIntent++;
    if (originalPolicy(value) || originalPolicy(policy())) {
      setBusy(true);
      setError("");
      cancelDiscovery();
      cancel();
      const epoch = generation;
      try {
        if (originalPolicy(value)) {
          const runtime = await getRuntimeInfo();
          if (epoch !== generation) return;
          if (
            !nativeReady() ||
            !runtime.native ||
            !runtime.capabilities?.includes(
              value === "dop" ? "native_dsd_dop" : "native_integer_pcm",
            )
          )
            throw new Error(
              t(
                value === "dop"
                  ? "Mettez à jour Phémios pour utiliser une sortie DSD via DoP."
                  : "Mettez à jour Phémios pour utiliser le PCM entier natif.",
              ),
            );
        }
        await writeCrossfade.settled();
        await writeVolume.settled();
        await writeDsp.settled();
        if (epoch !== generation) return;
        let cursorRetained = !!restoredBookmark && state().status === "idle";
        if (
          originalPolicy(policy()) ||
          ["playing", "paused", "connecting"].includes(state().status) ||
          state().device === "@hqplayer"
        ) {
          const stopped = {
              ...state(),
              position_ms: progress.committedPosition(),
              seek_id: progress.committedSeekId(),
            },
            volumeTicket = volumeRevision;
          const reply = await playbackControl("stop", null);
          if (epoch !== generation) return;
          const confirmation = parsePlayback(reply ?? (await playbackState()));
          if (epoch !== generation) return;
          if (confirmation.status === "error")
            throw Error(confirmation.error || t("Lecture indisponible."));
          cursorRetained =
            ["playing", "paused", "connecting", "idle"].includes(stopped.status) &&
            retainStoppedCursor(stopped, confirmation, volumeTicket);
        }
        if (epoch !== generation) return;
        if (value === "dop")
          await playbackControl("mute", (pendingOutputGain ?? state().volume) === 0);
        if (!cursorRetained) await refresh(epoch);
        if (epoch !== generation) return;
        const destinationOutputs = parseOutputs(await playbackOutputs(value));
        if (epoch !== generation) return;
        const selected = device();
        // Transport wrappers retain the host's exact device identity. Never match a
        // display name or promote a system default into an explicit original-bit DAC.
        const retained = selected
          ? destinationOutputs.find(
              (output) =>
                outputMatchesPolicy(value, output.id) &&
                physicalOutputId(output.id) === physicalOutputId(selected),
            )?.id
          : undefined;
        // The output panel may have requested the old inventory while Stop was pending.
        cancelDiscovery();
        batch(() => {
          setPolicy(value);
          setDevice(retained ?? "");
          setOutputs(destinationOutputs);
        });
        // A native DAC is chosen in this process, never synchronized into the browser or another machine.
        if (!originalPolicy(value))
          saveAudio({ ...audio(), policy: value as AudioPreferences["policy"] });
        outputProfiles?.rememberOutput(device());
      } catch (failure) {
        if (epoch === generation) setError(message(failure));
      } finally {
        if (epoch === generation) {
          setBusy(false);
          if (!timer && ["playing", "paused", "connecting"].includes(state().status))
            void refresh(epoch);
        }
      }
      return;
    }
    const previous = policy(),
      preferences = audioPreferenceRevision;
    setPolicy(value);
    if (["playing", "paused", "connecting"].includes(state().status)) {
      const applied = await action("policy", value);
      if (applied !== true || preferences !== audioPreferenceRevision) {
        if (applied === false && preferences === audioPreferenceRevision && policy() === value)
          setPolicy(previous);
        return;
      }
    }
    try {
      saveAudio({ ...audio(), policy: value as AudioPreferences["policy"] });
      outputProfiles?.rememberOutput(device());
    } catch (failure) {
      setError(message(failure));
    }
  }
  /** The mode picker routes HQPlayer to its real output, never to a fictitious DSP policy. */
  async function chooseMode(value: string) {
    if (
      busy() ||
      (isCd() && !["dsp", "without-effects"].includes(value)) ||
      !["hqplayer", "without-effects", "dsp", "dop", "bit-perfect"].includes(value)
    )
      return;
    const held = lifetime,
      profile = interfaceProfileIdentity();
    const current = () => held === lifetime && profile === interfaceProfileIdentity();
    if (value === "hqplayer") {
      if (device() === "@hqplayer") return;
      if (!outputs().some((output) => output.id === "@hqplayer")) {
        setError(t("Connectez HQPlayer dans Préférences · Lecture, puis actualisez les sorties."));
        return;
      }
      if (originalPolicy(policy())) await choosePolicy("without-effects");
      if (current() && !originalPolicy(policy())) await chooseOutput("@hqplayer");
      return;
    }
    if (device() === "@hqplayer" || state().device === "@hqplayer") {
      await chooseOutput("");
      if (!current() || device() === "@hqplayer" || state().device === "@hqplayer") return;
    }
    if (current()) await choosePolicy(value);
  }
  /** Public cache visibility does not grant another source's session or selection rights. */
  function canSelectReference(reference: string) {
    if (cdReference(reference)) return nativeReady() && localCd?.allowed() === true;
    if (!reference || !ready() || (availableFor && !availableFor(reference))) return false;
    return !sessionFor || ["user", "admin"].includes(sessionFor(reference)?.account.role ?? "");
  }
  function canStart(reference = target()) {
    if (outputUnavailable() || !canSelectReference(reference)) return false;
    if (cdReference(reference)) return device() !== "@hqplayer" && !originalPolicy(policy());
    return (
      !originalPolicy(policy()) ||
      (nativeReady() && !!device() && outputMatchesPolicy(policy(), device()))
    );
  }
  async function startRows(
    rows: PlayableSelection[],
    index: number,
    epoch: number,
    resume?: Pick<PlaybackBookmark, "positionMs" | "order" | "shuffled" | "repeat">,
    fadeIn = false,
  ) {
    if (localCd?.beforeOutput) {
      await localCd.beforeOutput(() => epoch === generation);
      if (epoch !== generation) return;
    }
    if (resume) {
      const runtime = await getRuntimeInfo();
      if (epoch !== generation) return;
      if (!runtime.capabilities?.includes("native_playback_resume"))
        throw Error(t("Mettez à jour Phémios pour reprendre la file enregistrée."));
    }
    if (fadeIn) {
      if (originalPolicy(policy()) || device() === "@hqplayer")
        throw Error(t("Le fondu de réveil nécessite une sortie avec volume logiciel."));
      if (nativeReady() && !(await getRuntimeInfo()).capabilities?.includes("native_alarm_fade"))
        throw Error(t("Mettez à jour Phémios pour activer le fondu de réveil."));
      if (epoch !== generation) return;
    }
    if (rows.some((row) => !canStart(row.reference))) throw new Error(t("Lecture indisponible."));
    setAlbumVideoQueue(undefined);
    // A new run may retain the same reference/index (HQPlayer has no queue ticket).
    // Retire unsent seeks before startup IO, rather than waiting for its first snapshot.
    progress.reset();
    // Startup belongs to this source before capability IO can race a logout.
    setPendingReference(rows[index]?.reference ?? rows[0]?.reference ?? "");
    if (originalPolicy(policy())) {
      const dop = policy() === "dop";
      const reference = rows[index]?.reference ?? rows[0]?.reference ?? "";
      const runtime = await getRuntimeInfo();
      if (epoch !== generation) return;
      if (
        !runtime.native ||
        !runtime.capabilities?.includes(dop ? "native_dsd_dop" : "native_integer_pcm")
      )
        throw new Error(
          t(
            dop
              ? "Mettez à jour Phémios pour utiliser une sortie DSD via DoP."
              : "Mettez à jour Phémios pour utiliser le PCM entier natif.",
          ),
        );
      const info = await requestAede<{ capabilities?: unknown }>(
        "/api/v1/status",
        {},
        "GET",
        null,
        referenceSource(reference),
        sessionFor?.(reference),
      );
      if (epoch !== generation) return;
      if (
        !Array.isArray(info?.capabilities) ||
        !info.capabilities.includes(dop ? "dsd_original_playback" : "integer_pcm_transport_v1")
      )
        throw new Error(
          t(
            dop
              ? "Mettez à jour puis redémarrez Aède pour lire le DSD via DoP."
              : "Mettez à jour puis redémarrez Aède pour le transport PCM entier.",
          ),
        );
    }
    await configureAudio(epoch);
    if (epoch !== generation) return;
    if (resume) {
      await playbackControl("repeat", resume.repeat);
      if (epoch !== generation) return;
    }
    if (rows.some((row) => !canStart(row.reference))) throw new Error(t("Lecture indisponible."));
    const disc = cdReference(rows[0]?.reference ?? "");
    const volumeTicket = volumeRevision;
    let reply: unknown;
    if (disc) {
      if (rows.some((row) => cdReference(row.reference)?.token !== disc.token))
        throw new Error(t("Une file CD ne peut pas recevoir de pistes du catalogue."));
      const profile = await readProfile();
      if (epoch !== generation) return;
      await startCd(
        disc.token,
        rows.map((row) => row.reference),
        device(),
        index,
        policy(),
        profile,
      );
    } else {
      if (resume)
        reply = await playbackStart(
          rows.map((row) => row.reference),
          device(),
          index,
          policy(),
          { positionMs: resume.positionMs, order: resume.order, shuffled: resume.shuffled },
        );
      else if (fadeIn)
        reply = await playbackStart(
          rows.map((row) => row.reference),
          device(),
          index,
          policy(),
          undefined,
          true,
        );
      else
        reply = await playbackStart(
          rows.map((row) => row.reference),
          device(),
          index,
          policy(),
        );
    }
    if (epoch !== generation) return;
    if (await refresh(epoch, rows, true, reply == null ? undefined : { reply, volumeTicket })) {
      if (epoch === generation) restoredBookmark = undefined;
      return true;
    }
    return false;
  }
  /** Reopen canonical retained rows through the ordinary source/owner admission and resume ramp. */
  async function startPreparedSelection(rows: PlayableSelection[], positionMs = 0, fadeIn = false) {
    if (
      busy() ||
      !rows.length ||
      rows.length > 4096 ||
      !Number.isSafeInteger(positionMs) ||
      positionMs < 0 ||
      rows.some((row) => !canStart(row.reference) || row.radio || row.video)
    )
      throw Error(t("Sélection de lecture invalide."));
    beforeStart();
    setBusy(true);
    setError("");
    cancel();
    const epoch = generation;
    try {
      const confirmed = await startRows(
        rows,
        0,
        epoch,
        positionMs > 0
          ? {
              positionMs,
              order: rows.map((_, i) => i),
              shuffled: false,
              repeat: localCd?.repeatOverride?.() ?? audio().repeat,
            }
          : undefined,
        fadeIn,
      );
      if (!confirmed && epoch === generation) throw Error(error() || t("Lecture indisponible."));
    } catch (failure) {
      if (epoch === generation) setError(message(failure));
      throw failure;
    } finally {
      if (epoch === generation) {
        setPendingReference("");
        setBusy(false);
        if (!timer && ["playing", "paused", "connecting"].includes(state().status))
          void refresh(epoch);
      }
    }
  }
  /** Physical tracks share the same metadata publication and poll as the catalogue player. */
  async function startDisc(disc: CdDisc, index = 0) {
    const rows = cdSelection(disc);
    if (busy() || index < 0 || index >= rows.length || rows.some((row) => !canStart(row.reference)))
      return;
    beforeStart();
    setBusy(true);
    setError("");
    cancel();
    const epoch = generation;
    try {
      await startRows(rows, index, epoch);
    } catch (failure) {
      if (epoch === generation) setError(message(failure));
    } finally {
      if (epoch === generation) {
        setPendingReference("");
        setBusy(false);
      }
    }
  }
  async function startReference(
    reference = target(),
    positionMs?: number,
    preferredEdition = true,
  ) {
    if (
      positionMs !== undefined &&
      (!reference.startsWith("track:") ||
        !Number.isSafeInteger(positionMs) ||
        positionMs < 0 ||
        positionMs > 31_536_000_000)
    ) {
      setError(t("Position de reprise invalide."));
      return;
    }
    const cd = cdReference(reference);
    if (cd) {
      const disc = discTarget();
      if (!disc || disc.token !== cd.token) {
        setError(t("Le CD a changé. Actualisez la liste des lecteurs."));
        return;
      }
      return startDisc(
        disc,
        disc.tracks.findIndex((track) => track.reference === reference),
      );
    }
    if (!canStart(reference) || busy() || !catalog) return;
    beforeStart();
    const current = selection()[state().index];
    if (
      positionMs === undefined &&
      state().status === "paused" &&
      ((current?.reference === reference && selection().length === 1) ||
        (current?.album?.reference === reference && !sessionFor?.(reference)))
    ) {
      await action("resume");
      return;
    }
    setBusy(true);
    setError("");
    cancel();
    const epoch = generation;
    setPendingReference(reference);
    try {
      const owner = sessionFor?.(reference);
      const current = () =>
        epoch === generation && (!sessionFor || sessionFor(reference) === owner);
      const response = await readPlaybackReference(
        reference,
        owner,
        current,
        undefined,
        undefined,
        preferredEdition,
      );
      if (!current()) return;
      const data = catalog(),
        rows = playbackSelection(response, data.albums, data.artists);
      const queued = selection();
      const captureExtras = (playing: readonly PlayableSelection[]) => {
        const actual = playing[0]?.album?.reference;
        const queueId = state().queue_id;
        if (
          current() &&
          owner &&
          queueId > 0 &&
          reference.startsWith("release:") &&
          actual &&
          playing.every((row) => row.album?.reference === actual)
        )
          setAlbumVideoQueue({ reference: actual, queueId, owner, rows: playing });
      };
      if (
        positionMs === undefined &&
        state().status === "paused" &&
        reference.startsWith("release:") &&
        queued[state().index]?.album?.reference === rows[0]?.album?.reference &&
        (preferredEdition ||
          (queued.length === rows.length &&
            rows.every((row, index) => row.reference === queued[index]?.reference)))
      ) {
        setPendingReference("");
        setBusy(false);
        if (await action("resume")) captureExtras(queued);
        return;
      }
      const confirmed = await startRows(
        rows,
        0,
        epoch,
        positionMs
          ? {
              positionMs,
              order: rows.map((_, index) => index),
              shuffled: false,
              repeat: audio().repeat,
            }
          : undefined,
      );
      if (confirmed) captureExtras(rows);
    } catch (failure) {
      if (epoch === generation) setError(message(failure));
    } finally {
      if (epoch === generation) {
        setPendingReference("");
        setBusy(false);
      }
    }
  }
  async function startSelection(value: unknown) {
    return admitSelection(value);
  }
  /** A captured asynchronous selection shares playback admission; undefined means the read was canceled. */
  async function readSelection(
    load: (current: () => boolean) => Promise<unknown>,
    source: SourceId,
    initialReference?: string,
    fadeIn = false,
  ) {
    return admitSelection(undefined, load, source, initialReference, fadeIn);
  }
  async function admitSelection(
    value: unknown,
    load?: (current: () => boolean) => Promise<unknown>,
    source?: SourceId,
    initialReference?: string,
    fadeIn = false,
  ) {
    if (!ready() || busy() || !catalog || (source && !canStart(`track:@phemios/${source}/queue`)))
      return;
    beforeStart();
    setBusy(true);
    setError("");
    if (!load) cancel();
    let epoch = generation;
    setPendingSource(source);
    try {
      const resolved = load ? await load(() => epoch === generation) : value;
      if (epoch !== generation || (load && resolved === undefined)) return;
      if (load) {
        cancel();
        epoch = generation;
      }
      const data = catalog(),
        rows = playbackSelection(resolved, data.albums, data.artists);
      const index =
        initialReference === undefined
          ? 0
          : rows.findIndex((row) => row.reference === initialReference);
      if (index < 0) throw Error(t("La piste demandée n’est plus dans cette sélection."));
      if (rows.some((row) => row.radio)) {
        if (!localCd?.deferSelection)
          throw Error(t("Lecture de radios indisponible dans cette sortie."));
        setBusy(false);
        await localCd.deferSelection(rows, index, fadeIn);
      } else await startRows(rows, index, epoch, undefined, fadeIn);
    } catch (failure) {
      if (epoch === generation) {
        setError(message(failure));
        throw failure;
      }
    } finally {
      if (epoch === generation) {
        setPendingReference("");
        setPendingSource(undefined);
        setBusy(false);
      }
    }
  }
  /** Append a captured source without replacing the live stream. A canonical track reference limits admission to that identity. */
  async function appendSelection(
    load: (current: () => boolean) => Promise<unknown>,
    source: SourceId,
    reference?: string,
  ) {
    if (isCd()) throw new Error(t("Une file CD ne peut pas recevoir de pistes du catalogue."));
    if (!canStart(`track:@phemios/${source}/queue`) || busy() || appending() || !catalog)
      throw new Error(t("Lecture indisponible."));
    if (device() === "@hqplayer")
      throw new Error(t("L’ajout à la file HQPlayer n’est pas pris en charge."));
    const ownerReference = `track:@phemios/${source}/queue`,
      owner = sessionFor?.(ownerReference);
    if (sessionFor && (!owner || owner.account.role === "auditor"))
      throw new Error(t("Votre compte ne permet pas la lecture."));
    const existing = selection();
    if (existing.length && referenceSource(existing[0]!.reference) !== source)
      throw new Error(t("Lecture de plusieurs origines non prise en charge dans une seule file."));
    const held = lifetime,
      profile = interfaceProfileIdentity(),
      ticket = ++addition;
    setAppending(true);
    const current = () =>
      held === lifetime &&
      ticket === addition &&
      selection() === existing &&
      profile === interfaceProfileIdentity() &&
      (!sessionFor || sessionFor(ownerReference) === owner);
    let pollingEpoch: number | undefined;
    try {
      const raw = await load(current);
      if (!current() || raw === undefined) return 0;
      if (!canStart(ownerReference)) throw new Error(t("Lecture indisponible."));
      if (device() === "@hqplayer")
        throw new Error(t("L’ajout à la file HQPlayer n’est pas pris en charge."));
      const data = catalog();
      // A music-only selection can be empty while the exact edition still has included clips.
      const items = (raw as { items?: unknown } | null)?.items;
      const emptyEdition =
        reference?.startsWith("release:") && Array.isArray(items) && items.length === 0;
      let rows = emptyEdition
        ? []
        : queueAdditionSelection(raw, data.albums, data.artists, reference);
      const first = rows[0];
      let album = first?.album;
      if (
        reference?.startsWith("release:") &&
        owner &&
        localCd?.deferAppend &&
        (emptyEdition ||
          (first &&
            album?.reference === reference &&
            rows.every((row) => row.album?.reference === reference)))
      ) {
        const videos = await readAlbumVideos(reference, owner);
        if (!current()) return 0;
        if (busy() || !canStart(ownerReference)) throw new Error(t("Lecture indisponible."));
        if (device() === "@hqplayer")
          throw new Error(t("L’ajout à la file HQPlayer n’est pas pris en charge."));
        if (videos?.items.length) {
          if (!first || !album) {
            album = albumFromDetail(await readAlbumDetail(reference, owner), reference);
            if (!current()) return 0;
          }
          const audioCount = first?.albumTotal ?? album.trackCount;
          if (
            album.reference !== reference ||
            !Number.isSafeInteger(audioCount) ||
            audioCount! < 0 ||
            audioCount! > 4096
          )
            throw Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
          const albumTotal = audioCount! + albumVideoCount(videos.items);
          rows = [
            ...rows.map((row) => ({ ...row, albumTotal })),
            ...albumVideoQueueRows(
              album,
              videos,
              audioCount!,
              first?.artist ?? album.artistName ?? missingAlbumArtist(album),
            ),
          ];
        }
      }
      if (!rows.length) throw Error(t("Sélection vide ou supérieure à 4096 pistes."));
      if (
        rows.some((row) => referenceSource(row.reference) !== source) ||
        existing.length + rows.length > 4096
      )
        throw new Error(t("Sélection audio invalide ou trop volumineuse (4096 pistes maximum)."));
      if (busy() || !canStart(ownerReference)) throw Error(t("Lecture indisponible."));
      if (device() === "@hqplayer")
        throw Error(t("L’ajout à la file HQPlayer n’est pas pris en charge."));
      const deferred = await localCd?.deferAppend?.(rows);
      if (deferred !== undefined) return deferred;
      if (rows.some((row) => row.video)) throw new Error(t("Lecture indisponible."));
      if (busy()) throw new Error(t("Lecteur occupé, réessayez."));
      setBusy(true);
      const active = ["playing", "paused", "connecting"].includes(state().status);
      const next = [...existing, ...rows];
      cancel();
      pollingEpoch = generation;
      if (active)
        await playbackAppend(
          state().queue_id,
          existing.length,
          rows.map((row) => row.reference),
        );
      if (
        pollingEpoch !== generation ||
        profile !== interfaceProfileIdentity() ||
        (sessionFor && sessionFor(ownerReference) !== owner)
      )
        return 0;
      const order = [
        ...orderedQueue().map((row) => row.index),
        ...rows.map((_, index) => existing.length + index),
      ];
      batch(() => {
        setSelection(next);
        setRetainedOrder(order);
        setState((s) => ({ ...s, total: next.length, queue: order }));
      });
      if (active) await refresh(pollingEpoch);
      return rows.length;
    } finally {
      if (ticket === addition) setAppending(false);
      if (pollingEpoch === generation) {
        setBusy(false);
        if (!timer && ["playing", "paused", "connecting"].includes(state().status))
          void refresh(pollingEpoch);
      }
    }
  }
  /** Footer admission follows the queued source; accepted buffering permits Pause, never another start. */
  function canTogglePlayback() {
    if (busy()) return false;
    if (playbackToggleAction(state().status) === "pause") return true;
    if (state().status === "paused") return canStart(state().reference);
    return canStart(
      orderedQueue()[0]?.reference ?? (target() || discTarget()?.tracks[0]?.reference),
    );
  }
  /** Resume the prepared order before falling back to the page. Explicit contextual Play still replaces it. */
  async function togglePlayback() {
    if (!canTogglePlayback()) return;
    if (playbackToggleAction(state().status) === "pause") return action("pause");
    if (state().status === "paused") return action("resume");
    if (restoredBookmark) {
      const saved = capturePlaybackBookmark(
        restoredBookmark.owner,
        selection(),
        orderedQueue().map((row) => row.index),
        state(),
      );
      if (!saved) return;
      if (saved.rows.some((row) => !canStart(row.reference))) return;
      beforeStart();
      setBusy(true);
      setError("");
      cancel();
      const epoch = generation;
      try {
        await startRows(saved.rows, saved.index, epoch, saved);
      } catch (failure) {
        if (epoch === generation) setError(message(failure));
      } finally {
        if (epoch === generation) {
          setPendingReference("");
          setBusy(false);
        }
      }
      return;
    }
    const prepared =
      orderedQueue().find(
        (row) => row.index === state().index && row.reference === state().reference,
      ) ?? orderedQueue()[0];
    if (prepared) return playQueueOccurrence(prepared.index);
    if (discTarget()) return startDisc(discTarget()!);
    return startReference();
  }
  /** Contextual additions reuse canonical expansion; failures surface through the existing player feedback. */
  async function appendReference(
    reference: string,
    load?: (current: () => boolean) => Promise<unknown>,
  ) {
    const held = lifetime,
      owner = sessionFor?.(reference);
    let current: (() => boolean) | undefined;
    setError("");
    try {
      return await appendSelection(
        (admitted) => {
          current = admitted;
          return load
            ? load(admitted)
            : readPlaybackReference(reference, owner, admitted, undefined, undefined, false);
        },
        referenceSource(reference),
        load ? undefined : reference,
      );
    } catch (failure) {
      if (
        held === lifetime &&
        (!current || current()) &&
        (!sessionFor || sessionFor(reference) === owner)
      )
        setError(message(failure));
      return 0;
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined,
    generation = 0,
    lifetime = 0,
    addition = 0;
  let snapshotFailure = "";
  function cancel() {
    generation++;
    snapshotFailure = "";
    clearTimeout(timer);
    timer = undefined;
  }
  function snapshotVolume(value: ReturnType<typeof parsePlayback>, ticket: number) {
    if (ticket !== volumeRevision) return state().volume;
    return value.device === "@hqplayer" ? value.volume : (pendingOutputGain ?? value.volume);
  }
  async function refresh(
    epoch: number,
    rows?: PlayableSelection[],
    retry = true,
    observation?: { reply: unknown; volumeTicket: number },
  ): Promise<boolean> {
    if (epoch !== generation) return false;
    try {
      const volumeTicket = observation?.volumeTicket ?? volumeRevision;
      const value = parsePlayback(observation ? observation.reply : await playbackState());
      if (epoch !== generation) return false;
      const selected = rows ?? selection();
      if (value.queue.some((index) => index >= selected.length))
        throw new Error(t("File de lecture invalide."));
      // Queue consumers must never observe new metadata paired with old occurrence indices.
      batch(() => {
        if (rows) setSelection(rows);
        if (rows || value.queue.length)
          setRetainedOrder(value.queue.length ? value.queue : selected.map((_, index) => index));
        // A snapshot captured before an acknowledged gain write must not undo the footer's mute.
        const volume = snapshotVolume(value, volumeTicket);
        if (volume > 0 && (pendingOutputGain === undefined || value.device !== "@hqplayer"))
          audibleVolume = volume;
        setState({ ...value, volume });
        if (snapshotFailure && error() === snapshotFailure) setError("");
        snapshotFailure = "";
      });
      if (!["idle", "ended", "error"].includes(value.status))
        scheduleRefresh(
          epoch,
          value.device === "@hqplayer"
            ? 250
            : ["playing", "connecting"].includes(value.status)
              ? 60
              : 250,
        );
      return true;
    } catch (failure) {
      if (epoch !== generation) return false;
      // Retry only the observation. Replaying Start could replace the audible visit.
      if (retry && rows) return refresh(epoch, rows, false);
      const active = !rows && ["playing", "paused", "connecting"].includes(state().status);
      if (!retry || !active) {
        snapshotFailure = message(failure);
        setError(snapshotFailure);
      }
      if (active) scheduleRefresh(epoch, retry ? 250 : 500, false);
      return false;
    }
  }
  function scheduleRefresh(epoch: number, delay: number, retry = true) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void refresh(epoch, undefined, retry);
    }, delay);
  }
  function retainedStep(direction: -1 | 1) {
    const queue = orderedQueue(),
      at = queue.findIndex((row) => row.index === state().index);
    if (at < 0) return;
    let next = at + direction;
    if (state().repeat === "all") next = (next + queue.length) % queue.length;
    return queue[next];
  }
  /** Restored/ended queues have no native actor; their saved order still admits neighbours. */
  function canStep(direction: -1 | 1) {
    if (busy() || state().status === "connecting") return false;
    if (["playing", "paused"].includes(state().status)) {
      if (direction < 0 || state().repeat === "all") return true;
      const queue = orderedQueue();
      return queue.length
        ? queue.findIndex((row) => row.index === state().index) + 1 < queue.length
        : state().index + 1 < state().total;
    }
    const next = retainedStep(direction);
    return !!next && canSelectReference(next.reference);
  }
  function prepareCursor(position: number, snapshot = state()) {
    const saved = capturePlaybackBookmark(
      restoredBookmark?.owner ?? "",
      selection(),
      orderedQueue().map((row) => row.index),
      { ...snapshot, status: "idle", position_ms: position },
    );
    if (!saved) return false;
    restoredBookmark = position > 0 || restoredBookmark ? saved : undefined;
    progress.reset();
    batch(() => {
      setSelection(saved.rows);
      setRetainedOrder(saved.order);
      setState({
        ...snapshot,
        status: "idle",
        reference: saved.rows[saved.index]!.reference,
        index: saved.index,
        total: saved.rows.length,
        queue: saved.order,
        queue_id: snapshot.queue_id + (snapshot.status === "idle" ? 0 : 1),
        position_ms: saved.positionMs,
        duration_ms: saved.durationMs,
        level: 0,
        levels: [0, 0, 0, 0],
        dsp_processing_active: false,
      });
    });
    return true;
  }
  /** Stop acknowledgement is authoritative, while an already-retired actor keeps the saved cursor. */
  function retainStoppedCursor(
    stopped: PlaybackState,
    confirmation: PlaybackState,
    volumeTicket: number,
  ) {
    const retained =
      confirmation.status === "idle" &&
      confirmation.queue_id === stopped.queue_id &&
      selection()[confirmation.index]?.reference === confirmation.reference;
    const cursor = retained
      ? {
          reference: confirmation.reference,
          index: confirmation.index,
          duration_ms: confirmation.duration_ms,
          position_ms:
            confirmation.index !== stopped.index || confirmation.seek_id >= stopped.seek_id
              ? confirmation.position_ms
              : stopped.position_ms,
        }
      : stopped;
    return prepareCursor(cursor.position_ms, {
      ...stopped,
      ...cursor,
      history_confirmed: confirmation.history_confirmed,
      ...(confirmation.history_revision !== undefined
        ? { history_revision: confirmation.history_revision }
        : {}),
      volume: snapshotVolume(confirmation, volumeTicket),
    });
  }
  async function seek(position: number) {
    const value = state();
    if (
      busy() ||
      !Number.isSafeInteger(position) ||
      position < 0 ||
      position > 31_536_000_000 ||
      (value.duration_ms !== null && position > value.duration_ms)
    )
      return;
    if (value.status === "idle" && value.reference.startsWith("track:")) {
      prepareCursor(position);
      return;
    }
    return progress.seek(position);
  }
  async function action(command: string, value: unknown = null): Promise<boolean | void> {
    if (command === "seek" && typeof value === "number") return seek(value);
    if (command === "stop" && state().status === "idle" && state().reference) return true;
    if (
      ["next", "previous"].includes(command) &&
      !["playing", "paused", "connecting"].includes(state().status)
    ) {
      const direction = command === "next" ? 1 : -1;
      if (!canStep(direction)) return;
      const next = retainedStep(direction);
      if (next) {
        const resume =
          restoredBookmark?.rows[restoredBookmark.index] === selection()[next.index]
            ? restoredBookmark
            : undefined;
        progress.reset();
        cancel();
        setError("");
        setState((current) => ({
          ...idlePlayback,
          device: current.device,
          volume: current.volume,
          queue_id: current.queue_id,
          total: current.total,
          queue: current.queue,
          repeat: current.repeat,
          shuffled: current.shuffled,
          reference: next.reference,
          index: next.index,
          position_ms: resume?.positionMs ?? 0,
          duration_ms: resume ? resume.durationMs : (next.durationMs ?? null),
        }));
      }
      return;
    }

    if (
      ["resume", "jump", "next", "previous"].includes(command) &&
      !canStart(state().reference || selection()[0]?.reference || "")
    )
      return;
    if (busy()) return;
    if (command === "resume" && state().status === "paused") beforeStart();
    if (command === "queue" && !["playing", "paused", "connecting"].includes(state().status)) {
      const edit = value as { queue_id?: unknown; order?: unknown } | null;
      const held = orderedQueue().map((row) => row.index),
        requested = edit?.order;
      if (
        edit?.queue_id !== state().queue_id ||
        !Array.isArray(requested) ||
        requested.length !== held.length ||
        new Set(requested).size !== held.length ||
        requested.some((index) => !held.includes(index))
      ) {
        setError(t("File de lecture invalide."));
        return;
      }
      batch(() => {
        setRetainedOrder(requested);
        setState((s) => ({ ...s, queue: requested, shuffled: false }));
      });
      return;
    }
    if (
      command === "stop" ||
      (command === "next" && orderedQueue().at(-1)?.index === state().index)
    )
      setAlbumVideoQueue(undefined);
    const stopped =
      command === "stop"
        ? {
            ...state(),
            position_ms: progress.committedPosition(),
            seek_id: progress.committedSeekId(),
          }
        : undefined;
    progress.reset();
    setBusy(true);
    setError("");
    cancel();
    const epoch = generation,
      profile = interfaceProfileIdentity(),
      preferences = audioPreferenceRevision,
      volumeTicket = volumeRevision;
    const currentProfile = () =>
      epoch === generation &&
      profile === interfaceProfileIdentity() &&
      (command !== "policy" || preferences === audioPreferenceRevision);
    try {
      if (localCd?.beforeOutput && ["resume", "jump", "next", "previous"].includes(command)) {
        await localCd?.beforeOutput?.(() => epoch === generation);
        if (epoch !== generation) return;
      }
      if (command === "resume" && pendingOutputGain !== undefined) {
        if (policy() === "dop") await playbackControl("mute", dopSilence());
        else if (!originalPolicy(policy())) await applyOutputGain(epoch);
        if (epoch !== generation) return;
      }
      const reply = await playbackControl(command, value);
      if (epoch !== generation) return;
      if (
        currentProfile() &&
        command === "repeat" &&
        ["off", "one", "all"].includes(String(value))
      ) {
        appliedRepeat = value as AudioPreferences["repeat"];
        saveAudio({ ...audio(), repeat: appliedRepeat });
      }
      if (stopped) {
        const confirmation = parsePlayback(reply ?? (await playbackState()));
        if (epoch !== generation) return;
        if (confirmation.status === "error")
          throw Error(confirmation.error || t("Lecture indisponible."));
        if (retainStoppedCursor(stopped, confirmation, volumeTicket)) return true;
      }
      await refresh(epoch);
      if (currentProfile()) return true;
    } catch (failure) {
      if (epoch === generation) {
        if (currentProfile()) setError(message(failure));
        // Playback can remain owned by the other connected source while the
        // interface profile changes. Resume its polling even for retired feedback.
        void refresh(epoch);
        if (currentProfile()) return false;
      }
    } finally {
      if (epoch === generation) setBusy(false);
    }
  }
  async function start(tracks: readonly Track[], album: Album, artist: string, index = 0) {
    if (!ready() || busy() || tracks.some((track) => !canStart(track.reference))) return;
    beforeStart();
    setBusy(true);
    setError("");
    cancel();
    const epoch = generation;
    try {
      if (!tracks.length || tracks.length > 4096 || index < 0 || index >= tracks.length)
        throw new Error(t("Sélection limitée à 4096 pistes."));
      const owner = sessionFor?.(album.reference);
      if (owner && catalog && (await supportsAlbumVisibility(album.reference, owner))) {
        if (epoch !== generation || sessionFor?.(album.reference) !== owner) return;
        const explicit = tracks[index]!.reference;
        const response = await readPlaybackReference(
          album.reference,
          owner,
          () => epoch === generation && sessionFor?.(album.reference) === owner,
          explicit,
        );
        if (epoch !== generation || sessionFor?.(album.reference) !== owner) return;
        const data = catalog(),
          rows = playbackSelection(response, data.albums, data.artists);
        const start = rows.findIndex((row) => row.reference === explicit);
        if (start < 0) throw new Error(t("La piste demandée n’est plus dans cet album."));
        await startRows(rows, start, epoch);
        return;
      }
      if (epoch !== generation || (owner && sessionFor?.(album.reference) !== owner)) return;
      await startRows(
        tracks.map((track, offset) => ({
          reference: track.reference,
          title: track.title,
          album,
          artist,
          durationMs: track.duration_ms,
          number: offset + 1,
          albumTotal: tracks.length,
        })),
        index,
        epoch,
      );
    } catch (failure) {
      if (epoch === generation) setError(message(failure));
    } finally {
      if (epoch === generation) {
        setPendingReference("");
        setBusy(false);
      }
    }
  }
  let discoveryRevision = 0;
  let discoveryTimer: ReturnType<typeof setTimeout> | undefined,
    finishDiscovery: (() => void) | undefined;
  function cancelDiscovery() {
    discoveryRevision++;
    clearTimeout(discoveryTimer);
    finishDiscovery?.();
    discoveryTimer = undefined;
    finishDiscovery = undefined;
    setDiscovering(false);
  }
  async function discover(replace = false) {
    if (!outputReady() || (discovering() && !replace)) return;
    if (discovering()) cancelDiscovery();
    const epoch = lifetime,
      ticket = ++discoveryRevision;
    const current = () => epoch === lifetime && ticket === discoveryRevision;
    setDiscovering(true);
    setError("");
    const minimum = new Promise<void>((resolve) => {
      finishDiscovery = resolve;
      discoveryTimer = setTimeout(resolve, 1000);
    });
    try {
      const value = parseOutputs(await playbackOutputs(policy()));
      if (current()) setOutputs(value);
    } catch (failure) {
      if (current()) setError(message(failure));
    } finally {
      await minimum;
      if (current()) cancelDiscovery();
    }
  }
  const writeVolume = createAudioSettingQueue(
    volumeSettingScope,
    async (value, current, pending) => {
      try {
        await playbackControl("volume", value);
        if (current()) {
          pendingOutputGain = undefined;
          if (value > 0) audibleVolume = value;
          volumeRevision++;
          setState((s) => ({ ...s, volume: value }));
          saveAudio({ ...audio(), volume: value });
        }
      } catch (failure) {
        if (current() && !pending()) setError(message(failure));
      } finally {
        if (current() && !pending()) requestedVolume = undefined;
      }
    },
  );
  /** Browser media inherit the last admitted gain, including an unfinished native choice. */
  async function settledVolume() {
    await writeVolume.settled();
    return pendingOutputGain ?? (policy() === "dop" && state().dop_muted ? 0 : state().volume);
  }
  function rememberVolume(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 1) return;
    // A browser-media gain supersedes pending native writes and their unsent choices.
    pendingOutputGain = value;
    volumeLifetime++;
    requestedVolume = undefined;
    if (value > 0) audibleVolume = value;
    volumeRevision++;
    setState((s) => ({ ...s, volume: value }));
    try {
      saveAudio({ ...audio(), volume: value });
    } catch (failure) {
      setError(message(failure));
    }
  }
  async function volume(value: number) {
    if (originalPolicy(policy())) {
      setError(
        t(
          policy() === "dop"
            ? "Le volume logiciel est indisponible en DoP ; utilisez le DAC."
            : "Le volume logiciel est indisponible en PCM entier ; utilisez le DAC.",
        ),
      );
      return;
    }
    if (!Number.isFinite(value) || value < 0 || value > 1) return;
    if (!outputReady()) {
      rememberVolume(value);
      return;
    }
    requestedVolume = { ...volumeSettingScope(), value };
    await writeVolume(value);
  }
  async function toggleMute() {
    if (policy() === "dop") {
      const muted = !dopSilence();
      if (await action("mute", muted)) rememberVolume(muted ? 0 : audibleVolume);
    } else if (state().device === "@hqplayer") {
      if (await action("mute")) rememberVolume(state().volume);
    } else {
      const intent = requestedVolume;
      const latest =
        intent?.lifetime === volumeLifetime && intent.profile === interfaceProfileIdentity()
          ? intent.value
          : state().volume;
      await volume(latest > 0 ? 0 : audibleVolume);
    }
  }
  async function chooseOutputDirect(id: string) {
    if (busy()) return;
    if (id !== "" && !outputMatchesPolicy(policy(), id)) {
      setError(t("Cette sortie ne correspond pas au transport DSD/PCM choisi."));
      return;
    }
    if (!outputAvailable(id)) {
      setError(t("Sortie audio indisponible ou déconnectée."));
      return;
    }
    const previous = device(),
      held = lifetime,
      profile = interfaceProfileIdentity();
    setError("");
    setDevice(id);
    // HQPlayer retains its queue after natural completion; retire that owner before PCM settings.
    if (state().device === "@hqplayer" || !["idle", "ended", "error"].includes(state().status)) {
      const applied = await action(
        id === "@hqplayer" || previous === "@hqplayer" || state().device === "@hqplayer"
          ? "stop"
          : "output",
        id,
      );
      if (
        applied === false &&
        held === lifetime &&
        profile === interfaceProfileIdentity() &&
        device() === id
      )
        setDevice(previous);
    }
  }
  async function chooseOutput(id: string) {
    if (busy() || outputProfiles?.busy()) return;
    const held = lifetime,
      owner = interfaceProfileIdentity();
    try {
      const recalled = id === "@hqplayer" || isCd() ? undefined : outputProfiles?.recall(id);
      let applied: boolean | undefined;
      // Ordinary output commands retain synchronous admission when no profile is bound.
      if (recalled === undefined) await chooseOutputDirect(id);
      else applied = await recalled;
      if (
        held === lifetime &&
        owner === interfaceProfileIdentity() &&
        (applied === true || device() === id)
      )
        outputProfiles?.rememberOutput(device());
    } catch (failure) {
      if (held === lifetime && owner === interfaceProfileIdentity()) setError(message(failure));
    }
  }
  async function applyListeningProfile(
    document: string,
    mode: ListeningPolicy,
    destination: string,
    current: () => boolean,
  ) {
    if (busy() || !nativeReady() || destination === "@hqplayer")
      throw Error(t("Le profil DSP ne peut pas être appliqué dans cette sortie."));
    const held = lifetime,
      owner = interfaceProfileIdentity();
    let expectedTransport = generation,
      expectedDsp = dspIntent,
      expectedRouting = routingIntent;
    const admitted = () =>
      current() &&
      held === lifetime &&
      owner === interfaceProfileIdentity() &&
      expectedTransport === generation &&
      expectedDsp === dspIntent &&
      expectedRouting === routingIntent;
    async function owned<T>(operation: () => Promise<T>): Promise<T> {
      if (!admitted()) throw Error(t("La sortie audio a changé."));
      const pending = operation();
      expectedTransport = generation;
      expectedRouting = routingIntent;
      const result = await pending;
      if (!admitted()) throw Error(t("La sortie audio a changé."));
      return result;
    }
    const canonical = await playbackProfile(document);
    const route = outputRoute(destination, mode);
    const inventory = parseOutputs(await playbackOutputs(mode));
    if (!admitted()) throw Error(t("La sortie audio a changé."));
    if (destination && !inventory.some((row) => row.id === route))
      throw Error(t("Sortie audio indisponible ou déconnectée."));
    const previous = { mode: policy(), device: device(), profile: await readProfile() };
    const move = route !== device() || mode !== policy();
    const resume = move && state().status === "playing";
    if (resume) {
      await owned(() => pauseForHandoff(admitted));
      if (state().status !== "paused") throw Error(t("La lecture n’a pas pu être mise en pause."));
    }
    try {
      if (!admitted()) throw Error(t("La sortie audio a changé."));
      if (device() === "@hqplayer" || state().device === "@hqplayer")
        await owned(() => chooseOutputDirect(""));
      await owned(() => choosePolicy(mode));
      if (!admitted() || policy() !== mode)
        throw Error(error() || t("Le mode de lecture n’a pas pu être appliqué."));
      if (!originalPolicy(mode)) {
        expectedDsp = ++dspIntent;
        retireEqualizer();
        await owned(() => writeDsp(canonical));
      } else {
        // Retain the selected draft without sending PCM processing into original-word output.
        const value = JSON.parse(canonical) as Record<string, unknown>;
        const settings = parseDspSettings(
          Object.fromEntries(
            [
              "normalize",
              "bass",
              "treble",
              "preamp",
              "true_peak",
              "ceiling_db",
              "crossfeed",
              "equalizer",
            ]
              .filter((key) => Object.hasOwn(value, key))
              .map((key) => [key, value[key]]),
          ),
        );
        expectedDsp = ++dspIntent;
        appliedDsp = settings;
        setDsp(settings);
        setAppliedProfile(canonical);
        writePlaybackProfile(canonical);
        saveAudio({ ...audio(), dsp: settings });
      }
      if (!admitted()) throw Error(t("La sortie audio a changé."));
      setOutputs(inventory);
      if (route !== device()) await owned(() => chooseOutputDirect(route));
      if (!admitted() || device() !== route) throw Error(error() || t("La sortie audio a changé."));
      if (resume && !originalPolicy(mode) && state().status === "paused")
        await owned(() => action("resume"));
    } catch (failure) {
      if (admitted()) {
        await owned(() => choosePolicy(previous.mode));
        if (!originalPolicy(previous.mode)) {
          expectedDsp = ++dspIntent;
          await owned(() => writeDsp(previous.profile));
        }
        if (device() !== previous.device) await owned(() => chooseOutputDirect(previous.device));
      }
      throw failure;
    }
  }
  /** Remove exactly one occurrence; only the currently removed stream may stop or advance. */
  async function removeOccurrence(occurrence: number) {
    const existing = selection(),
      order = orderedQueue().map((row) => row.index),
      retainedCursor = restoredBookmark ? state() : undefined;
    if (busy() || !order.includes(occurrence) || state().device === "@hqplayer") return false;
    addition++;
    setAppending(false);
    progress.reset();
    cancel();
    const epoch = generation,
      id = state().queue_id,
      active = ["playing", "paused", "connecting"].includes(state().status);
    setBusy(true);
    setError("");
    try {
      const value = parsePlayback(
        await playbackControl(
          active ? "remove" : "clear",
          active ? { queue_id: id, index: occurrence } : null,
        ),
      );
      if (epoch !== generation) return false;
      if (
        active &&
        ((value.total > 0 && value.queue_id !== id) ||
          value.queue.length !== order.length - 1 ||
          value.queue.includes(occurrence) ||
          value.queue.some((index) => !order.includes(index)) ||
          (value.total && value.total !== existing.length))
      )
        throw new Error(t("File de lecture invalide."));
      if (
        !active &&
        (value.status !== "idle" || value.total || value.queue.length || value.reference)
      )
        throw new Error(t("File de lecture invalide."));
      batch(() => {
        if (active) {
          if (!value.total) setSelection([]);
          setRetainedOrder(value.queue);
          setState({ ...value, volume: state().volume });
        } else {
          const retained = order.filter((index) => index !== occurrence);
          const original = [...retained].sort((a, b) => a - b);
          const remaining = original.map((index) => existing[index]!);
          const remapped = new Map(original.map((index, slot) => [index, slot]));
          const next = retained.map((index) => remapped.get(index)!);
          if (!remaining.length) resumePersistence.clear();
          setSelection(remaining);
          setRetainedOrder(next);
          const current =
            retainedCursor && retainedCursor.index !== occurrence
              ? remapped.get(retainedCursor.index)
              : undefined;
          setState({
            ...value,
            total: remaining.length,
            queue: next,
            volume: state().volume,
            ...(current === undefined
              ? {}
              : {
                  index: current,
                  reference: retainedCursor!.reference,
                  position_ms: retainedCursor!.position_ms,
                  duration_ms: retainedCursor!.duration_ms,
                  shuffled: retainedCursor!.shuffled,
                  repeat: retainedCursor!.repeat,
                }),
          });
          if (!remaining.length) restoredBookmark = undefined;
        }
      });
      if (["playing", "paused", "connecting"].includes(value.status)) void refresh(epoch);
      return true;
    } catch (failure) {
      if (epoch === generation) {
        setError(message(failure));
        if (active) void refresh(epoch);
      }
      return false;
    } finally {
      if (epoch === generation) setBusy(false);
    }
  }
  /** Confirm native stop/clear before discarding occurrences; output/account preferences remain resident. */
  async function clearQueue() {
    if (busy() || !selection().length) return false;
    addition++;
    setAppending(false);
    progress.reset();
    cancel();
    const epoch = generation;
    setBusy(true);
    setClearing(true);
    setError("");
    try {
      const value = parsePlayback(await playbackControl("clear", null));
      if (epoch !== generation) return false;
      if (value.status !== "idle" || value.total || value.queue.length || value.reference)
        throw new Error(t("File de lecture invalide."));
      resumePersistence.clear();
      restoredBookmark = undefined;
      batch(() => {
        setSelection([]);
        setRetainedOrder([]);
        setPendingReference("");
        setPendingSource(undefined);
        setState({ ...value, volume: state().volume });
      });
      return true;
    } catch (failure) {
      if (epoch === generation) {
        setError(message(failure));
        if (["playing", "paused", "connecting"].includes(state().status)) void refresh(epoch);
      }
      return false;
    } finally {
      if (epoch === generation) {
        setBusy(false);
        setClearing(false);
      }
    }
  }
  let revocation: { epoch: number; pending: Promise<boolean> } | undefined;
  /** Revoke audio admission immediately, including an unfinished start. Native Clear also cancels pending HQPlayer activation. */
  function revoke(): Promise<boolean> {
    restoredBookmark = undefined;
    if (revocation?.epoch === generation) return revocation.pending;
    addition++;
    lifetime++;
    volumeLifetime++;
    progress.reset();
    cancelDiscovery();
    cancel();
    const epoch = generation;
    appliedRepeat = audio().repeat;
    restoreProfile();
    appliedDsp = audio().dsp ?? { ...defaultDspSettings };
    setDsp(appliedDsp);
    appliedCrossfade = audio().crossfadeMs;
    setCrossfade(appliedCrossfade);
    restoreNativeChoices();
    batch(() => {
      setAppending(false);
      setBusy(true);
      setClearing(true);
      setError("");
      setSelection([]);
      setRetainedOrder([]);
      setPendingReference("");
      setPendingSource(undefined);
      setState({ ...idlePlayback, volume: state().volume });
      setTarget("");
    });
    const pending = clearRevoked(epoch);
    revocation = { epoch, pending };
    void pending.finally(() => {
      if (revocation?.pending === pending) revocation = undefined;
    });
    return pending;
  }
  async function clearRevoked(epoch: number) {
    try {
      // Unlike an ordinary queue edit, revocation must reach native audio even while busy or empty.
      const value = parsePlayback(await playbackControl("clear", null));
      if (epoch !== generation) return false;
      if (value.status !== "idle" || value.total || value.queue.length || value.reference)
        throw new Error(t("File de lecture invalide."));
      return true;
    } catch (failure) {
      if (epoch !== generation) return false;
      setError(message(failure));
      try {
        await playbackControl("stop", null);
      } catch {
        // Keep the first failure visible; metadata stays revoked regardless of native failure.
      }
      return false;
    } finally {
      if (epoch === generation) {
        setBusy(false);
        setClearing(false);
      }
    }
  }
  function reset() {
    restoredBookmark = undefined;
    setClearing(false);
    addition++;
    setAppending(false);
    progress.reset();
    lifetime++;
    volumeLifetime++;
    cancelDiscovery();
    cancel();
    setBusy(false);
    appliedRepeat = audio().repeat;
    restoreProfile();
    appliedDsp = audio().dsp ?? { ...defaultDspSettings };
    setDsp(appliedDsp);
    appliedCrossfade = audio().crossfadeMs;
    setCrossfade(appliedCrossfade);
    restoreNativeChoices();
    batch(() => {
      setState({ ...idlePlayback, volume: state().volume });
      setSelection([]);
      setRetainedOrder([]);
      setPendingReference("");
      setPendingSource(undefined);
    });
    setOutputs(undefined);
    setDevice("");
    setError("");
    setTarget("");
    setRemaining(false);
    preferenceKey = "";
    setPolicy("without-effects");
  }
  const restoreTime = () => {
    try {
      const next = interfacePreferences.getItem("phemios.duration") === "true";
      setRemaining(next);
    } catch {
      setError(t("Préférence de durée indisponible."));
    }
  };
  if (typeof window !== "undefined")
    window.addEventListener("phemios-settings-loaded", restoreTime);
  if (typeof window !== "undefined")
    window.addEventListener("phemios-settings-loaded", restoreAudio);
  onCleanup(() => {
    if (typeof window !== "undefined")
      window.removeEventListener("phemios-settings-loaded", restoreTime);
    if (typeof window !== "undefined")
      window.removeEventListener("phemios-settings-loaded", restoreAudio);
    progress.reset();
    lifetime++;
    volumeLifetime++;
    cancelDiscovery();
    cancel();
  });
  const queueOrder = createMemo(() => state().queue, undefined, {
    equals: (previous, next) =>
      previous.length === next.length && previous.every((index, offset) => index === next[offset]),
  });
  // Keep occurrence objects resident even when native Jump briefly clears/replaces its order.
  const occurrences = createMemo(() => selection().map((row, index) => ({ ...row, index })));
  const orderedQueue = createMemo(() => {
    const rows = occurrences(),
      order = queueOrder();
    return (
      order.length
        ? order
        : retainedOrder().length
          ? retainedOrder()
          : rows.map((_, index) => index)
    ).map((index) => rows[index]!);
  });
  /** Replay retained order after Stop; active queues retain their native occurrence jump. */
  async function playQueueOccurrence(occurrence: number): Promise<boolean | void> {
    if (["playing", "paused", "connecting"].includes(state().status))
      return action("jump", occurrence);
    if (!outputReady() || busy() || !Number.isSafeInteger(occurrence)) return;
    const ordered = orderedQueue(),
      index = ordered.findIndex((row) => row.index === occurrence);
    if (
      index < 0 ||
      !ordered.length ||
      ordered.length > 4096 ||
      !canStart(ordered[index]?.reference ?? "")
    )
      return;
    beforeStart();
    setBusy(true);
    setError("");
    cancel();
    const epoch = generation;
    try {
      await startRows(ordered, index, epoch);
    } catch (failure) {
      if (epoch === generation) setError(message(failure));
    } finally {
      if (epoch === generation) {
        setPendingReference("");
        setBusy(false);
      }
    }
  }
  /** Empty transport state must not impersonate a source after Stop or during admission. */
  const ownsSource = (source: SourceId) =>
    pendingSource() === source ||
    [state().reference, selection()[0]?.reference, pendingReference()].some(
      (reference) =>
        !!reference && !cdReference(reference) && referenceSource(reference) === source,
    );
  let restoredBookmark: PlaybackBookmark | undefined;
  const resumePersistence = createQueueResume({
    scope: localCd?.resumeScope,
    session: (source) => sessionFor?.(`track:@phemios/${source}/resume`),
    rows: selection,
    order: () => orderedQueue().map((row) => row.index),
    state: () => ({ ...state(), position_ms: progress.committedPosition() }),
    failure: (failure) => setError(message(failure)),
    restore: (saved) => {
      if (selection().length || busy()) return;
      restoredBookmark = saved;
      batch(() => {
        setSelection(saved.rows);
        setRetainedOrder(saved.order);
        setState({
          ...idlePlayback,
          volume: state().volume,
          reference: saved.rows[saved.index]!.reference,
          index: saved.index,
          total: saved.rows.length,
          queue: saved.order,
          position_ms: saved.positionMs,
          duration_ms: saved.durationMs,
          shuffled: saved.shuffled,
          repeat: saved.repeat,
        });
      });
    },
  });
  function pauseForHandoff(current = () => true) {
    return waitForPlaybackPause({
      current,
      busy,
      status: () => state().status,
      pause: () => action("pause"),
      refresh: async () => {
        clearTimeout(timer);
        timer = undefined;
        await refresh(generation);
      },
    });
  }
  bindPlaybackClose({
    pause: pauseForHandoff,
    save: async () => {
      resumePersistence.flush();
      await localCd?.beforeClose?.();
    },
    failure: (failure) => setError(message(failure)),
  });
  const listeningProfiles = createOutputProfiles({
    device,
    policy: () => policy() as ListeningPolicy,
    context: () => [lifetime, generation, dspIntent, routingIntent].join(":"),
    revision: () => {
      appliedProfile();
      return dspIntent;
    },
    enabled: () => nativeReady(),
    call: (request) => playbackPresets(request),
    read: readProfile,
    apply: applyListeningProfile,
  });
  outputProfiles = listeningProfiles;
  restoreOutputChoice();
  return {
    outputProfiles: listeningProfiles,
    ambience,
    pauseForHandoff,
    isCd,
    setDiscTarget,
    startDisc,
    canStart,
    clearing,
    clearQueue,
    revoke,
    removeOccurrence,
    appending,
    appendSelection,
    appendReference,
    ownsSource,
    playQueueOccurrence,
    canStep,
    togglePlayback,
    canTogglePlayback,
    /** Monotonic actor-poll generation; temporary pauses cannot resume after another transport operation. */
    transportRevision: () => generation,
    seek,
    committedSeekPosition: progress.committedPosition,
    previewSeek: progress.preview,
    clearSeekPreview: progress.clearPreview,
    seekPosition: progress.position,
    seeking: progress.pending,
    target,
    setTarget,
    startReference,
    albumVideoPlan: albumVideoQueue,
    albumVideoContinuation,
    dismissAlbumVideos(queueId?: number) {
      setAlbumVideoQueue((current) =>
        queueId === undefined || current?.queueId === queueId ? undefined : current,
      );
    },
    startSelection,
    startPreparedSelection,
    readSelection,
    identify,
    remaining,
    toggleTime,
    policy,
    isDop: () => policy() === "dop",
    choosePolicy,
    chooseMode,
    chooseCrossfade,
    dsp,
    resetDsp,
    dspConfigured: () => hasCustomDspSettings(dsp(), appliedProfile()),
    chooseDsp,
    chooseProfile,
    chooseProfileEdit,
    equalizerRevision,
    readProfile,
    profileRevision: () => {
      // Resource-only acknowledgements must also retire editors with unchanged quick controls.
      appliedProfile();
      return dspIntent;
    },
    dsdPcmRate,
    chooseDsdPcmRate,
    assumeAlacLayout,
    chooseAssumeAlacLayout,
    measureAlbumNormalization,
    chooseMeasureAlbumNormalization,
    rampMs,
    chooseRampMs,
    importImpulse,
    clearImpulse,
    crossfade,
    toggleMute,
    muted,
    state,
    outputs,
    outputUnavailable,
    discovering,
    device,
    error,
    busy,
    ready: outputReady,
    start,
    action,
    discover,
    cancelDiscovery,
    chooseOutput,
    volume,
    settledVolume,
    /** Last confirmed positive gain of the current interface profile, shared by browser media. */
    unmutedVolume: () => audibleVolume,
    rememberVolume,
    reset,
    queue: orderedQueue,
    current: () => {
      const row = selection()[state().index];
      return row?.reference === state().reference ? row : undefined;
    },
  };
}
