import { parseDevices, deviceKey, slimprotoDevice, receiverFailure, type Device } from "./profiles";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { requestAede } from "../platform/desktop";
import { referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import { t } from "../i18n";
interface Run {
  audio_chain?: unknown;
  id: number;
  status: string;
  failure?: string | undefined;
}
const root = "/api/admin/v1/network-audio";
/** Explicit network-device commands belong to one exact source/login; ordinary browsing never discovers LAN devices. */
export function createNetworkAudio(options: {
  source: () => SourceId;
  session: (source: SourceId) => AccountSession | undefined;
  queue: () => readonly { reference: string }[];
  beforeStart: (current: () => boolean) => Promise<void>;
  profile?: () => Promise<unknown>;
  policy?: () => string;
  report?: (command: string, outcome: string) => void;
}) {
  const scope = createMemo(() => ({
    source: options.source(),
    owner: options.session(options.source()),
  }));
  type Scope = ReturnType<typeof scope>;
  const [devices, setDevices] = createSignal<Device[]>([]),
    [runDevice, setRunDevice] = createSignal<Device>(),
    [profiles, setProfiles] = createSignal(false),
    [dspReady, setDspReady] = createSignal(false),
    [requestedProcessing, setRequestedProcessing] = createSignal<"original" | "dsp">(),
    [runProcessing, setRunProcessing] = createSignal<"original" | "dsp">(),
    [observed, setObserved] = createSignal<{ key: string; sha256: string }>(),
    [discoveredBind, setDiscoveredBind] = createSignal(""),
    [run, setRun] = createSignal<Run>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [readError, setReadError] = createSignal("");
  let observedAt = 0;
  let submittedPlay: Promise<void> | undefined;
  let alive = true,
    serial = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  const current = (held: Scope, ticket: number) => alive && held === scope() && ticket === serial;
  const active = () => ["running", "stopping"].includes(run()?.status ?? "");
  const desiredProcessing = () =>
    requestedProcessing() ??
    ((options.policy?.() ?? (options.profile ? "dsp" : "without-effects")) === "dsp"
      ? "dsp"
      : "original");
  const processing = () =>
    active() ? (runProcessing() ?? desiredProcessing()) : desiredProcessing();
  createEffect(() => {
    scope();
    serial++;
    clearTimeout(timer);
    setDevices([]);
    setProfiles(false);
    setDspReady(false);
    setRequestedProcessing(undefined);
    setRunProcessing(undefined);
    setRunDevice(undefined);
    setObserved(undefined);
    setDiscoveredBind("");
    setRun(undefined);
    setError("");
    setReadError("");
    setBusy(false);
  });
  onCleanup(() => {
    alive = false;
    serial++;
    clearTimeout(timer);
  });
  function checkedRun(raw: unknown): Run {
    const row = raw as Run;
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      row.id <= 0 ||
      !["running", "stopping", "completed", "stopped", "stop_unconfirmed", "failed"].includes(
        row.status,
      )
    )
      throw new Error(t("Réponse audio réseau invalide."));
    return {
      id: row.id,
      status: row.status,
      failure: receiverFailure(row.failure),
      audio_chain: row.audio_chain,
    };
  }
  function publishRun(value: Run) {
    const device = runDevice();
    if (
      device &&
      (run()?.id !== value.id || run()?.status !== value.status || run()?.failure !== value.failure)
    ) {
      options.report?.(device.protocol + "_receiver", value.status);
      if (value.failure) options.report?.(device.protocol + "_receiver", value.failure);
    }
    observedAt = performance.now();
    setRun(value);
  }
  function releaseRun(replaced: boolean) {
    const device = runDevice();
    if (device) options.report?.(device.protocol + "_receiver", replaced ? "replaced" : "released");
    setReadError(replaced ? t("La session audio réseau a changé.") : "");
    setRun(undefined);
    setRunDevice(undefined);
  }
  let pollRevision = 0;
  function poll(held: Scope, ticket: number) {
    const revision = ++pollRevision;
    const accepted = () => current(held, ticket) && revision === pollRevision && active();
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!accepted()) return;
      try {
        const raw = await requestAede(root, {}, "GET", null, held.source, held.owner);
        if (!accepted()) return;
        if (raw === null) {
          releaseRun(false);
          return;
        }
        const value = checkedRun(raw);
        if (value.id !== run()?.id) {
          releaseRun(true);
          return;
        }
        setReadError("");
        publishRun(value);
        if (active()) poll(held, ticket);
      } catch (failure) {
        if (accepted()) {
          setReadError(String(failure));
          if (active()) poll(held, ticket);
        }
      }
    }, 1000);
  }
  async function perform(work: (held: Scope, ticket: number) => Promise<void>) {
    const held = scope();
    if (!alive || busy() || held.owner?.account.role !== "admin") return;
    const ticket = ++serial;
    setBusy(true);
    setError("");
    clearTimeout(timer);
    // Discovery/inspection can outlast the server lease of an audible run.
    if (active()) poll(held, ticket);
    try {
      await work(held, ticket);
    } catch (failure) {
      if (current(held, ticket))
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current(held, ticket)) {
        setBusy(false);
        if (active()) poll(held, ticket);
      }
    }
  }
  function start(
    bind: string,
    endpoint: string,
    settings: { pin?: string; replace?: boolean } = {},
  ) {
    const completion = perform(async (held, ticket) => {
      const tracks = options.queue().map((row) => row.reference);
      if (tracks.some((reference) => reference.startsWith("video:")))
        throw Error(t("La diffusion audio ne prend pas en charge les vidéos de la file."));
      const device = devices().find(
        (row) => deviceKey(row) === endpoint || row.endpoint === endpoint,
      );
      if (
        !device ||
        discoveredBind() !== bind ||
        active() ||
        !tracks.length ||
        tracks.length > 64 ||
        tracks.some((ref) => !ref.startsWith("track:") || referenceSource(ref) !== held.source)
      )
        throw new Error(
          t("Sélectionnez de 1 à 64 pistes de la même bibliothèque pour le lecteur réseau."),
        );
      if (
        device.protocol === "googlecast" &&
        (!settings.pin ||
          observed()?.key !== deviceKey(device) ||
          observed()?.sha256 !== settings.pin)
      )
        throw new Error(t("Inspectez puis vérifiez l’empreinte du récepteur Cast."));
      const mode = desiredProcessing();
      if (mode === "dsp" && !dspReady())
        throw new Error(t("Mettez à jour Aède pour appliquer le DSP aux sorties réseau."));
      const dsp = mode === "dsp" && options.profile ? await options.profile() : undefined;
      if (!current(held, ticket)) return;
      await options.beforeStart(() => current(held, ticket));
      if (!current(held, ticket)) return;
      submittedPlay = settled;
      const value = checkedRun(
        await requestAede(
          `${root}/play`,
          {},
          "POST",
          profiles()
            ? {
                bind,
                device: device.endpoint,
                tracks,
                protocol: device.protocol,
                replace: settings.replace === true,
                ...(dspReady() ? { processing: mode } : {}),
                ...(dsp === undefined ? {} : { dsp }),
                ...(device.protocol === "googlecast" ? { certificate_sha256: settings.pin } : {}),
              }
            : { bind, device: device.endpoint, tracks },
          held.source,
          held.owner,
        ),
      );
      if (!current(held, ticket)) {
        // A late accepted command must not leave an unowned receiver playing.
        await requestAede(
          `${root}/stop`,
          {},
          "POST",
          { id: value.id },
          held.source,
          held.owner,
        ).catch(() => {});
        return;
      }
      setReadError("");
      setRunDevice(device);
      setRunProcessing(mode);
      publishRun(value);
    });
    const settled = completion.finally(() => {
      if (submittedPlay === settled) submittedPlay = undefined;
    });
    return settled;
  }
  return {
    devices,
    discoveredBind,
    runDevice,
    profiles,
    processing,
    setProcessing: (value: string) => {
      if (busy() || active()) return;
      if (value !== "original" && value !== "dsp") throw Error(t("Traitement réseau invalide."));
      setRequestedProcessing(value);
    },
    observed,
    run,
    /** Cached lease response only: no extra request extends an unrelated receiver session. */
    observation: () =>
      run()?.status === "running" && !readError() && performance.now() - observedAt < 2500
        ? { audio_chain: run()?.audio_chain }
        : undefined,
    active,
    busy,
    /** A submitted Play must settle before another source can stop its exact run. */
    pendingStart: () => submittedPlay,
    error: () => error() || readError(),
    enabled: () => scope().owner?.account.role === "admin",
    clearError: () => {
      setError("");
      setReadError("");
    },
    cancelRead() {
      serial++;
      clearTimeout(timer);
      setBusy(false);
      if (active()) poll(scope(), serial);
    },
    discover: (bind: string, castOnly = false) =>
      perform(async (held, ticket) => {
        const info = await requestAede<{ capabilities?: string[] }>(
          "/api/v1/status",
          {},
          "GET",
          null,
          held.source,
          held.owner,
        );
        if (!current(held, ticket)) return;
        const modern = info.capabilities?.includes("network_audio_profiles") === true;
        setDspReady(info.capabilities?.includes("network_audio_dsp_f64_v1") === true);
        if (castOnly && !modern)
          throw new Error(t("Mettez à jour Aède pour rechercher des Chromecast."));
        if (!info.capabilities?.includes("network_audio_upnp"))
          throw new Error(t("Mettez à jour puis redémarrez Aède pour les sorties UPnP."));
        const raw = await requestAede<unknown>(
          `${root}/discover`,
          {},
          "POST",
          modern ? { bind, all: true } : { bind },
          held.source,
          held.owner,
        );
        if (!current(held, ticket)) return;
        setDevices(parseDevices(raw));
        setProfiles(modern);
        setDiscoveredBind(bind);
        setObserved(undefined);
        const errors = (raw as { errors?: unknown }).errors;
        if (Array.isArray(errors) && errors.length) {
          if (errors.includes("Cast discovery failed"))
            options.report?.("googlecast_discovery", "error");
          if (errors.includes("UPnP/OpenHome discovery failed"))
            options.report?.("upnp_discovery", "error");
          setError(t("La découverte de certains protocoles a échoué. Réessayez."));
        }
      }),
    addSlimproto: (bind: string, ip: string) =>
      perform(async (held, ticket) => {
        const device = slimprotoDevice(ip);
        const info = await requestAede<{ capabilities?: string[] }>(
          "/api/v1/status",
          {},
          "GET",
          null,
          held.source,
          held.owner,
        );
        if (!current(held, ticket)) return;
        if (!info.capabilities?.includes("network_audio_profiles"))
          throw new Error(t("Mettez à jour puis redémarrez Aède pour les sorties réseau."));
        const retained = discoveredBind() === bind ? devices() : [];
        if (retained.length >= 96 && !retained.some((row) => deviceKey(row) === deviceKey(device)))
          throw new Error(t("Trop d’appareils réseau."));
        setDevices(
          parseDevices({
            items: [...retained.filter((row) => deviceKey(row) !== deviceKey(device)), device],
          }),
        );
        setDspReady(info.capabilities?.includes("network_audio_dsp_f64_v1") === true);
        setProfiles(true);
        setDiscoveredBind(bind);
        setObserved(undefined);
      }),
    inspect: (key: string) =>
      perform(async (held, ticket) => {
        const device = devices().find((row) => deviceKey(row) === key);
        if (!profiles() || device?.protocol !== "googlecast") return;
        setObserved(undefined);
        const raw = await requestAede<{ sha256?: unknown }>(
          `${root}/inspect`,
          {},
          "POST",
          { bind: discoveredBind(), device: device.endpoint },
          held.source,
          held.owner,
        );
        if (!current(held, ticket)) return;
        if (typeof raw?.sha256 !== "string" || !/^[a-fA-F0-9]{64}$/.test(raw.sha256))
          throw new Error(t("Empreinte Cast invalide."));
        setObserved({ key, sha256: raw.sha256 });
      }),
    start,
    stop: () =>
      perform(async (held, ticket) => {
        const value = run();
        if (!value) return;
        const result = checkedRun(
          await requestAede(`${root}/stop`, {}, "POST", { id: value.id }, held.source, held.owner),
        );
        if (!current(held, ticket) || run()?.id !== value.id) return;
        if (result.id !== value.id) {
          releaseRun(true);
          return;
        }
        ++pollRevision;
        publishRun(result);
      }),
  };
}
