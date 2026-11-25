import { createEffect, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
export interface DeviceVolumeSnapshot {
  device: string;
  level: { scalar: number; decibels: number | null } | null;
}
export function parseDeviceVolume(raw: unknown): DeviceVolumeSnapshot {
  const v = raw as DeviceVolumeSnapshot;
  if (
    !v ||
    typeof v.device !== "string" ||
    !v.device ||
    v.device.length > 4096 ||
    /\p{Cc}/u.test(v.device) ||
    (v.level !== null &&
      (!v.level ||
        !Number.isFinite(v.level.scalar) ||
        v.level.scalar < 0 ||
        v.level.scalar > 1 ||
        (v.level.decibels !== null && !Number.isFinite(v.level.decibels))))
  )
    throw Error(t("Volume du périphérique invalide."));
  return v;
}
/** Poll only a mounted output panel. Unsent slider values coalesce; retired routes cannot publish. */
export function createDeviceVolume(host: {
  identity: () => unknown;
  device: () => string;
  enabled: () => boolean;
  call: (device: string, expected?: string, scalar?: number) => Promise<unknown>;
}) {
  const [snapshot, setSnapshot] = createSignal<DeviceVolumeSnapshot>();
  const [error, setError] = createSignal("");
  const [pending, setPending] = createSignal(false);
  let epoch = 0,
    disposed = false,
    requested: number | undefined,
    writer: object | undefined,
    readRevision = 0;
  const current = (held: number, owner: unknown) =>
    !disposed && held === epoch && owner === host.identity() && host.enabled();
  async function refresh() {
    if (!host.enabled() || writer) return;
    const held = epoch,
      owner = host.identity(),
      ticket = ++readRevision;
    try {
      const value = parseDeviceVolume(await host.call(host.device()));
      if (current(held, owner) && ticket === readRevision) {
        setSnapshot(value);
        setError("");
      }
    } catch (failure) {
      if (current(held, owner) && ticket === readRevision) {
        setSnapshot(undefined);
        setError(failure instanceof Error ? failure.message : String(failure));
      }
    }
  }
  async function choose(value: number) {
    if (!host.enabled() || !snapshot()?.level || !Number.isFinite(value) || value < 0 || value > 1)
      return;
    requested = value;
    readRevision++;
    if (writer) return;
    const token = {},
      held = epoch,
      owner = host.identity(),
      device = host.device(),
      expected = snapshot()!.device;
    writer = token;
    setPending(true);
    setError("");
    try {
      while (requested !== undefined && current(held, owner) && writer === token) {
        const scalar = requested;
        requested = undefined;
        const reply = parseDeviceVolume(await host.call(device, expected, scalar));
        if (reply.device !== expected) throw Error(t("La sortie audio a changé."));
        if (current(held, owner) && writer === token) setSnapshot(reply);
      }
    } catch (failure) {
      if (current(held, owner) && writer === token)
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (writer === token) {
        requested = undefined;
        writer = undefined;
        setPending(false);
      }
    }
  }
  createEffect(() => {
    host.identity();
    const enabled = host.enabled();
    epoch++;
    readRevision++;
    writer = undefined;
    requested = undefined;
    setPending(false);
    setSnapshot(undefined);
    setError("");
    let timer: ReturnType<typeof setTimeout>;
    const held = epoch;
    const poll = async () => {
      if (!disposed && held === epoch && enabled) {
        if (typeof document === "undefined" || !document.hidden) await refresh();
        if (held === epoch && !disposed) timer = setTimeout(() => void poll(), 750);
      }
    };
    if (enabled) void poll();
    onCleanup(() => clearTimeout(timer));
  });
  onCleanup(() => {
    disposed = true;
    epoch++;
  });
  return { snapshot, error, pending, refresh, choose };
}
