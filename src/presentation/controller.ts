import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
export interface Television {
  name: string;
  endpoint: string;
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
  | "preparing"
  | "connecting"
  | "playing"
  | "stopping"
  | "error";
export interface PresentationApi {
  devices: () => Promise<unknown>;
  inspect: (device: string) => Promise<string>;
  start: (
    airplay: boolean,
    device: string | undefined,
    reply: (value: { ready?: boolean; error?: string }) => void,
    content?: PresentationContent,
    viewId?: string,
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
    [status, setStatus] = createSignal<PresentationStatus>("idle"),
    [devices, setDevices] = createSignal<Television[]>([]),
    [selected, setSelected] = createSignal<Television>(),
    [pin, setPin] = createSignal(""),
    [trusted, setTrusted] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true,
    revision = 0,
    id: number | undefined,
    airplayAnchor: PresentationAnchor | undefined,
    timer: ReturnType<typeof setTimeout> | undefined;
  const active = () => ["preparing", "connecting", "playing", "stopping"].includes(status());
  const busy = () =>
    ["discovering", "inspecting", "preparing", "connecting", "stopping"].includes(status());
  const current = (ticket: number) => alive && ticket === revision;
  async function retire() {
    const held = id;
    id = undefined;
    clearTimeout(timer);
    try {
      if (held !== undefined) await api.stop(held);
    } finally {
      await view?.close();
    }
  }
  async function fail(failure: unknown, ticket: number) {
    if (!current(ticket)) return;
    setError(failure instanceof Error ? failure.message : String(failure));
    setStatus("error");
    try {
      await retire();
    } catch (stop) {
      const message = stop instanceof Error ? stop.message : String(stop);
      if (current(ticket) && message !== error() && !error().startsWith(`${message} · `))
        setError(`${error()} · ${message}`);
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
  return {
    /** Opaque revision routes a late failure only to its initiating control. */
    attempt: () => revision,
    kind,
    content,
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
    async discover() {
      if (active() || busy()) return;
      const ticket = ++revision;
      setKind("chromecast");
      setStatus("discovering");
      setError("");
      try {
        const raw = await api.devices();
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
              !/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(r.endpoint),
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
    },
    async select(device: Television) {
      if (active() || busy() || !devices().some((r) => r.endpoint === device.endpoint)) return;
      const ticket = ++revision;
      setSelected(device);
      setPin("");
      setTrusted(false);
      setStatus("inspecting");
      setError("");
      try {
        const value = await api.inspect(device.endpoint);
        if (!current(ticket)) return;
        if (!/^[a-fA-F0-9]{64}$/.test(value)) throw Error(t("Empreinte Cast invalide."));
        setPin(value);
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
    ) {
      if (busy() || active()) return;
      const device = selected(),
        fingerprint = pin();
      if (mode === "chromecast" && (!device || !trusted() || !fingerprint)) return;
      const ticket = ++revision;
      setKind(mode);
      setContent(mode === "airplay" ? content : "video");
      airplayAnchor = mode === "airplay" ? anchor : undefined;
      setError("");
      setStatus("preparing");
      let resolve!: () => void, reject!: (failure: Error) => void;
      const ready = new Promise<void>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      // Attach rejection handling before a fast native permission refusal can publish its reply.
      void ready.catch(() => {});
      try {
        if (mode !== "airplay" || content === "video") {
          const prepared = view ? view.open() : present();
          if (prepared) await prepared;
        }
        if (!current(ticket)) return;
        const held = await api.start(
          mode === "airplay",
          mode === "chromecast" ? device?.endpoint : undefined,
          (value) => {
            if (value.ready) resolve();
            else reject(Error(value.error || t("Le partage de la fenêtre a échoué.")));
          },
          mode === "airplay" ? content : "video",
          view?.id?.(),
        );
        if (!current(ticket)) {
          await api.stop(held);
          return;
        }
        if (!Number.isSafeInteger(held) || held <= 0) throw Error(t("État de partage invalide."));
        id = held;
        await ready;
        if (!current(ticket)) return;
        await api.connect(
          held,
          mode === "chromecast" ? device?.endpoint : undefined,
          mode === "chromecast" ? fingerprint : undefined,
          replace,
          airplayAnchor,
        );
        if (!current(ticket)) return;
        setStatus("connecting");
        poll(ticket);
      } catch (failure) {
        await fail(failure, ticket);
      }
    },
    async chooseAirplay() {
      if (kind() !== "airplay" || id === undefined) return;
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
