import { t } from "../i18n";
import { onCleanup } from "solid-js";
import { isTauri } from "@tauri-apps/api/core";
import { listenForPlaybackClose, finishPlaybackClose } from "../platform/desktop";
/** Normal native close waits for pause acknowledgement and a synchronous private checkpoint. */
export function bindPlaybackClose(options: {
  pause: () => Promise<unknown>;
  save: () => void | Promise<void>;
  failure: (error: unknown) => void;
}) {
  if (!isTauri()) return;
  let active = true,
    closing = false,
    unlisten: (() => Promise<void>) | undefined;
  void listenForPlaybackClose(async (ticket) => {
    if (!active || closing) return;
    closing = true;
    try {
      await options.pause();
    } catch (error) {
      if (active) options.failure(error);
    }
    try {
      if (active) await options.save();
    } catch (error) {
      if (active) options.failure(error);
    }
    try {
      if (active) await finishPlaybackClose(ticket);
    } catch (error) {
      if (active) options.failure(error);
    }
  })
    .then(async (cleanup) => {
      if (!active) await cleanup();
      else unlisten = cleanup;
    })
    .catch((error) => {
      if (active) options.failure(error);
    });
  onCleanup(() => {
    active = false;
    void unlisten?.().catch((error) => console.error(error));
  });
}

/** Command admission is not a pause acknowledgement: wait for the actor's terminal clock. */
export async function waitForPlaybackPause(options: {
  current?: () => boolean;
  busy: () => boolean;
  status: () => string;
  pause: () => Promise<unknown>;
  refresh: () => Promise<void>;
}) {
  const deadline = performance.now() + 3000;
  const current = options.current ?? (() => true);
  const active = () => ["playing", "connecting"].includes(options.status());
  const tick = async () => {
    if (performance.now() >= deadline)
      throw Error(t("La mise en pause de la lecture n’a pas pu être confirmée."));
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  };
  while (current() && options.busy()) await tick();
  if (!current() || !active()) return;
  await options.pause();
  while (current() && active()) {
    await tick();
    if (current()) await options.refresh();
  }
}
