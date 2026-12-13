import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
export interface Television {
  name: string;
  endpoint: string;
  identity?: string;
}
export interface PresentationAnchor {
  x: number;
  y: number;
}
export type PresentationContent = "audio" | "video";
export type PresentationKind = "chromecast" | "airplay";
export type PresentationStatus =
  | "idle"
  | "discovering"
  | "inspecting"
  | "pairing"
  | "preparing"
  | "connecting"
  | "playing"
  | "stopping"
  | "error";
export interface AirPlayAssociation {
  ticket: string;
  paired: boolean;
  repair?: string | null;
}
export interface PresentationApi {
  devices: (mode?: PresentationKind) => Promise<unknown>;
  airplay?: {
    prepare: (identity: string, endpoint: string) => Promise<AirPlayAssociation>;
    pair: (ticket: string, pin: string) => Promise<AirPlayAssociation>;
    cancel: (ticket: string) => Promise<void>;
    forget: (ticket: string) => Promise<void>;
  };
  inspect: (device: string) => Promise<string>;
  start: (
    airplay: boolean,
    device: string | undefined,
    reply: (value: { ready?: boolean; error?: string }) => void,
    content?: PresentationContent,
    viewId?: string,
    airplayAac?: boolean,
  ) => Promise<number>;
  connect: (
    id: number,
    device?: string,
    pin?: string,
    replace?: boolean,
    anchor?: PresentationAnchor,
  ) => Promise<void>;
  status: (id: number) => Promise<{ status: string; error?: string }>;
  stop: (id: number) => Promise<void>;
}
/** One explicit window share, independent of catalogue selection and local audio transport. */
export function createPresentation(
  api: PresentationApi,
  identity: () => unknown,
  view?: {
    open: () => Promise<void>;
    close: () => void | Promise<void>;
    id?: () => string | undefined;
  },
) {
  const [kind, setKind] = createSignal<PresentationKind>("chromecast"),
    [content, setContent] = createSignal<PresentationContent>("video"),
    [airplayAac, setAirplayAac] = createSignal(false),
    [status, setStatus] = createSignal<PresentationStatus>("idle"),
    [devices, setDevices] = createSignal<Television[]>([]),
    [selected, setSelected] = createSignal<Television>(),
    [pin, setPin] = createSignal(""),
    [trusted, setTrusted] = createSignal(false),
    [error, setError] = createSignal(""),
    [directAirplay, setDirectAirplay] = createSignal(false),
    [association, setAssociation] = createSignal<AirPlayAssociation>();
  let alive = true,
    revision = 0,
    id: number | undefined,
    starting: Promise<number> | undefined,
    retirement: Promise<void> | undefined,
    cancelReadiness: (() => void) | undefined,
    airplayAnchor: PresentationAnchor | undefined,
    timer: ReturnType<typeof setTimeout> | undefined;
  const active = () => ["preparing", "connecting", "playing", "stopping"].includes(status());
  const busy = () =>
    ["discovering", "inspecting", "pairing", "preparing", "connecting", "stopping"].includes(
      status(),
    );
  const current = (ticket: number) => alive && ticket === revision;
  const paired = () => association()?.paired === true;
  const pairingRequired = () => association()?.paired === false && !association()?.repair;
  const canForgetAirplay = () => paired() || !!association()?.repair;
  function checkedAssociation(value: AirPlayAssociation) {
    if (
      !value ||
      !/^[a-f0-9]{32}$/.test(value.ticket) ||
      typeof value.paired !== "boolean" ||
      (value.repair != null &&
        (typeof value.repair !== "string" || value.repair.length > 4096 || value.paired))
    )
      throw Error(t("Association AirPlay invalide."));
    return value;
  }
  async function retireAssociation() {
    const held = association();
    setAssociation(undefined);
    if (held) await api.airplay?.cancel(held.ticket);
  }
  async function retire() {
    cancelReadiness?.();
    cancelReadiness = undefined;
    // Repeated Stop/failure/account retirement shares the same owned cleanup. A late
    // close must finish before a successor is allowed to create its TV document.
    if (retirement) return retirement;
    const held = id,
      pending = starting;
    id = undefined;
    clearTimeout(timer);
    const cleanup = (async () => {
      try {
        try {
          // A refused start owns no ID; a late issued ID must retire before retry.
          const issued = held ?? (pending ? await pending.catch(() => undefined) : undefined);
          if (issued !== undefined) await api.stop(issued);
        } finally {
          await retireAssociation();
        }
      } finally {
        await view?.close();
      }
    })();
    retirement = cleanup;
    try {
      await cleanup;
    } finally {
      if (retirement === cleanup) retirement = undefined;
    }
  }
  async function fail(failure: unknown, ticket: number) {
    if (!current(ticket)) return;
    setError(failure instanceof Error ? failure.message : String(failure));
    setStatus("stopping");
    try {
      await retire();
    } catch (stop) {
      const message = stop instanceof Error ? stop.message : String(stop);
      if (
        current(ticket) &&
        message !== error() &&
        !(
          error().startsWith(message) &&
          [" · ", "\n"].some((separator) => error().slice(message.length).startsWith(separator))
        )
      )
        setError(`${error()} · ${message}`);
    } finally {
      if (current(ticket)) setStatus("error");
    }
  }
  function poll(ticket: number) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const held = id;
      if (!current(ticket) || held === undefined) return;
      try {
        const value = await api.status(held);
        if (!current(ticket) || id !== held) return;
        if (value.status === "error")
          throw Error(value.error || t("La transmission réseau a échoué."));
        if (value.status === "stopped") {
          await retire();
          if (current(ticket)) setStatus("idle");
          return;
        }
        if (!["connecting", "playing", "stopping"].includes(value.status))
          throw Error(t("État de partage invalide."));
        setStatus(value.status as PresentationStatus);
        poll(ticket);
      } catch (failure) {
        await fail(failure, ticket);
      }
    }, 1000);
  }
  async function stop() {
    const ticket = ++revision;
    setStatus("stopping");
    setError("");
    try {
      await retire();
      if (current(ticket)) setStatus("idle");
    } catch (failure) {
      if (current(ticket)) {
        setStatus("error");
        setError(String(failure));
      }
    }
  }
  async function select(device: Television) {
    if (
      active() ||
      busy() ||
      !devices().some((r) => r.endpoint === device.endpoint && r.identity === device.identity)
    )
      return;
    const ticket = ++revision;
    setSelected(device);
    setPin("");
    setTrusted(false);
    setStatus("inspecting");
    setError("");
    try {
      if (directAirplay()) {
        await retireAssociation();
        if (!current(ticket)) return;
        if (!api.airplay || !device.identity) throw Error(t("Récepteur AirPlay invalide."));
        const value = checkedAssociation(
          await api.airplay.prepare(device.identity, device.endpoint),
        );
        if (!current(ticket)) {
          await api.airplay.cancel(value.ticket);
          return;
        }
        setAssociation(value);
        if (value.repair) setError(value.repair);
        setStatus("idle");
        return;
      }
      const value = await api.inspect(device.endpoint);
      if (!current(ticket)) return;
      if (!/^[a-fA-F0-9]{64}$/.test(value)) throw Error(t("Empreinte Cast invalide."));
      setPin(value);
      setStatus("idle");
    } catch (failure) {
      await fail(failure, ticket);
    }
  }
  /** A user Stop retires the old grant, then verifies only that same receiver for an explicit retry. */
  async function stopAndRetainReceiver() {
    const receiver =
      active() && kind() === "airplay" && directAirplay() && paired() ? selected() : undefined;
    const stopped = stop(),
      stopTicket = revision;
    await stopped;
    if (!receiver || !current(stopTicket) || error()) return;
    // Reverify the known paired endpoint first; rediscover only when that connection fails.
    const verified = select(receiver),
      verificationTicket = revision;
    await verified;
    if (!current(verificationTicket) || paired()) return;
    const refreshed = discover("airplay"),
      discoveryTicket = revision;
    await refreshed;
    if (!current(discoveryTicket) || error()) return;
    const found = devices().find((device) => device.identity === receiver.identity);
    if (found) await select(found);
  }
  createEffect(
    on(
      identity,
      () => {
        void stop();
        setDevices([]);
        setSelected(undefined);
        setPin("");
        setTrusted(false);
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    alive = false;
    revision++;
    void retire().catch(() => {});
  });
  async function discover(mode: PresentationKind = "chromecast") {
    if (active() || busy()) return;
    const changed = kind() !== mode;
    const ticket = ++revision;
    setKind(mode);
    if (changed) setDevices([]);
    setDirectAirplay(mode === "airplay");
    setStatus("discovering");
    setError("");
    try {
      await retireAssociation();
      if (!current(ticket)) return;
      if (changed || mode === "airplay") {
        setSelected(undefined);
        setPin("");
        setTrusted(false);
      }
      if (mode === "airplay") {
        if (!api.airplay)
          throw Error(t("Mettez à jour Phémios pour choisir un récepteur AirPlay."));
      }
      const raw = mode === "airplay" ? await api.devices(mode) : await api.devices();
      if (!current(ticket)) return;
      const items = (raw as { items?: unknown })?.items;
      if (
        !Array.isArray(items) ||
        items.length > 32 ||
        items.some(
          (r) =>
            !r ||
            typeof r.name !== "string" ||
            !r.name.trim() ||
            r.name.length > 4096 ||
            typeof r.endpoint !== "string" ||
            !/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(r.endpoint) ||
            (mode === "airplay" &&
              (typeof r.identity !== "string" || !r.identity || r.identity.length > 255)),
        ) ||
        new Set(items.map((r) => r.endpoint)).size !== items.length
      )
        throw Error(t("Liste de téléviseurs invalide."));
      setDevices(items);
      setStatus("idle");
      if (selected() && !items.some((r) => r.endpoint === selected()?.endpoint)) {
        setSelected(undefined);
        setPin("");
        setTrusted(false);
      }
    } catch (failure) {
      await fail(failure, ticket);
    }
  }
  return {
    /** Opaque revision routes a late failure only to its initiating control. */
    attempt: () => revision,
    kind,
    content,
    airplayAac,
    status,
    devices,
    selected,
    pin,
    trusted,
    setTrusted,
    error,
    active,
    busy,
    stop,
    stopAndRetainReceiver,
    paired,
    pairingRequired,
    canForgetAirplay,
    discover,
    select,
    async pair(code: string) {
      const held = association();
      if (busy() || active() || !held || !pairingRequired() || !api.airplay) return;
      if (!/^\d{4,8}$/.test(code)) {
        setError(t("Saisissez le code affiché sur le téléviseur."));
        return;
      }
      const ticket = ++revision;
      setError("");
      setStatus("pairing");
      try {
        const value = checkedAssociation(await api.airplay.pair(held.ticket, code));
        if (!current(ticket)) {
          await api.airplay.cancel(value.ticket);
          return;
        }
        if (value.ticket !== held.ticket || !value.paired)
          throw Error(t("Association AirPlay invalide."));
        setAssociation(value);
        setStatus("idle");
      } catch (failure) {
        await fail(failure, ticket);
      }
    },
    async forgetAirplay() {
      const held = association();
      if (busy() || active() || !held || !api.airplay) return;
      const ticket = ++revision;
      setStatus("inspecting");
      setError("");
      try {
        await api.airplay.forget(held.ticket);
        if (!current(ticket)) return;
        setAssociation(undefined);
        setSelected(undefined);
        setStatus("idle");
      } catch (failure) {
        await fail(failure, ticket);
      }
    },
    async begin(
      mode: PresentationKind,
      present: () => void | Promise<void>,
      replace = false,
      anchor?: PresentationAnchor,
      content: PresentationContent = "video",
      useAac = false,
    ) {
      if (busy() || active()) return;
      const device = selected(),
        fingerprint = pin(),
        direct = mode === "airplay" && directAirplay();
      if (mode === "chromecast" && (!device || !trusted() || !fingerprint)) return;
      if (direct && (!device?.identity || !paired())) return;
      const ticket = ++revision;
      setKind(mode);
      setContent(mode === "airplay" ? content : "video");
      if (mode === "airplay") setAirplayAac(useAac);
      airplayAnchor = mode === "airplay" && !direct ? anchor : undefined;
      setError("");
      setStatus("preparing");
      let resolve!: () => void, reject!: (failure: Error) => void;
      const ready = new Promise<void>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      const cancel = () =>
        reject(new DOMException("Presentation readiness cancelled", "AbortError"));
      cancelReadiness = cancel;
      // Attach rejection handling before a fast native permission refusal or cancellation.
      void ready.catch(() => {});
      try {
        if (mode !== "airplay" || content === "video") {
          const prepared = view ? view.open() : present();
          if (prepared) await prepared;
        }
        if (!current(ticket)) return;
        const pendingStart = api.start(
          mode === "airplay",
          mode === "chromecast" || direct ? device?.endpoint : undefined,
          (value) => {
            if (value.ready) resolve();
            else reject(Error(value.error || t("Le partage de la fenêtre a échoué.")));
          },
          mode === "airplay" ? content : "video",
          view?.id?.(),
          ...(mode === "airplay" && useAac ? [true] : []),
        );
        starting = pendingStart;
        let held: number;
        try {
          held = await pendingStart;
        } finally {
          if (starting === pendingStart) starting = undefined;
        }
        if (!current(ticket)) {
          if (retirement) await retirement;
          else await api.stop(held);
          return;
        }
        if (!Number.isSafeInteger(held) || held <= 0) throw Error(t("État de partage invalide."));
        id = held;
        await ready;
        if (!current(ticket)) return;
        await api.connect(
          held,
          mode === "chromecast" || direct ? device?.endpoint : undefined,
          mode === "chromecast" ? fingerprint : undefined,
          direct ? false : replace,
          airplayAnchor,
        );
        if (!current(ticket)) return;
        setStatus("connecting");
        poll(ticket);
      } catch (failure) {
        await fail(failure, ticket);
      } finally {
        if (cancelReadiness === cancel) cancelReadiness = undefined;
      }
    },
    async chooseAirplay() {
      if (kind() !== "airplay" || id === undefined) return;
      if (directAirplay()) {
        await stop();
        if (!error()) await discover("airplay");
        return;
      }
      const ticket = revision,
        held = id;
      try {
        await api.connect(held, undefined, undefined, false, airplayAnchor);
      } catch (failure) {
        await fail(failure, ticket);
      }
    },
  };
}
