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
  busy: () => boolean;
  status: () => string;
  pause: () => Promise<unknown>;
  refresh: () => Promise<void>;
}) {
  const deadline = Date.now() + 3000;
  const active = () => ["playing", "connecting"].includes(options.status());
  const tick = async () => {
    if (Date.now() >= deadline)
      throw Error(t("La pause avant fermeture n’a pas pu être confirmée."));
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  };
  while (options.busy()) await tick();
  if (!active()) return;
  await options.pause();
  while (active()) {
    await tick();
    await options.refresh();
  }
}
