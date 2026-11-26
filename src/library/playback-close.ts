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

export { waitForPlaybackPause } from "./playback-handoff";
