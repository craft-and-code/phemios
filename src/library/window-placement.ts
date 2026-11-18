import { createEffect, onCleanup } from "solid-js";
import {
  getRuntimeInfo,
  isNative,
  readWindowPlacement,
  applyWindowPlacement,
} from "../platform/desktop";
import {
  interfacePreferences,
  interfaceProfileIdentity,
  interfaceProfileOwner,
} from "./account-preferences";
import { announceSetting } from "./saved-settings";
import { windowPlacementKey, parseWindowPlacement } from "./window-placement-model";
/** Restore once per admitted profile; normal close captures geometry and waits for Aède's writer. */
export function createWindowPlacement(options: {
  ready: () => boolean;
  writable?: () => boolean;
  flush: () => Promise<void>;
  failure: (error: string) => void;
}) {
  let disposed = false,
    generation = 0,
    last: unknown;
  const supported = isNative()
    ? getRuntimeInfo().then((v) => v.capabilities?.includes("native_window_placement") === true)
    : Promise.resolve(false);
  const fail = (error: unknown) => {
    if (!disposed) options.failure(error instanceof Error ? error.message : String(error));
  };
  const pendingKey = () =>
    windowPlacementKey + ".pending:" + encodeURIComponent(interfaceProfileOwner() ?? "device");
  const publish = (raw: string) => {
    interfacePreferences.setItem(windowPlacementKey, raw);
    announceSetting(windowPlacementKey, raw);
  };
  async function restore(raw: string, current = () => !disposed) {
    const placement = parseWindowPlacement(JSON.parse(raw));
    // A null native capture means fullscreen/minimized: keep the current window geometry.
    if ((await readWindowPlacement()) !== null && current()) await applyWindowPlacement(placement);
  }
  const boot = supported
    .then(async (enabled) => {
      if (!enabled || disposed) return;
      const raw = localStorage.getItem(windowPlacementKey + ".boot");
      if (raw !== null) await restore(raw);
    })
    .catch(fail);
  createEffect(() => {
    if (!options.ready()) return;
    const owner = interfaceProfileIdentity();
    if (last === owner) return;
    last = owner;
    const held = ++generation;
    void (async () => {
      await boot;
      if (
        !(await supported) ||
        disposed ||
        held !== generation ||
        owner !== interfaceProfileIdentity()
      )
        return;
      const key = pendingKey(),
        pending = localStorage.getItem(key);
      const raw = pending ?? interfacePreferences.getItem(windowPlacementKey);
      if (raw !== null)
        await restore(
          raw,
          () => !disposed && held === generation && owner === interfaceProfileIdentity(),
        );
      if (
        pending !== null &&
        !disposed &&
        held === generation &&
        owner === interfaceProfileIdentity() &&
        options.writable?.() !== false
      ) {
        publish(pending);
        await options.flush();
        if (
          !disposed &&
          owner === interfaceProfileIdentity() &&
          localStorage.getItem(key) === pending
        )
          localStorage.removeItem(key);
      }
    })().catch(fail);
  });
  onCleanup(() => {
    disposed = true;
    generation++;
  });
  return {
    async save() {
      if (!(await supported) || disposed) return;
      await boot;
      const owner = interfaceProfileIdentity();
      const raw = await readWindowPlacement();
      if (raw === null || disposed || owner !== interfaceProfileIdentity()) return;
      const placement = parseWindowPlacement(raw);
      localStorage.setItem(windowPlacementKey + ".boot", JSON.stringify(placement));
      if (options.writable?.() === false) return;
      const key = pendingKey(),
        encoded = JSON.stringify(placement);
      localStorage.setItem(key, encoded);
      publish(encoded);
      await options.flush();
      if (owner === interfaceProfileIdentity() && localStorage.getItem(key) === encoded)
        localStorage.removeItem(key);
    },
  };
}
