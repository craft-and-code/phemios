import { createEffect, createSignal, onCleanup } from "solid-js";

/** Fetch only while the selected station is playing and the tuner is visible. */
export function createRadioNowPlaying(
  station: () => string | undefined,
  read: (uuid: string) => Promise<string | null>,
) {
  const [title, setTitle] = createSignal<{ visit: string; text: string }>();
  createEffect(() => {
    const uuid = station();
    setTitle(undefined);
    if (!uuid) return;
    const selected = uuid;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      let value: string | null = null;
      try {
        value = await read(selected);
      } catch {
        // Metadata is optional. A failed probe cannot interrupt playback.
      }
      if (!active) return;
      const text = value?.trim();
      setTitle(text ? { visit: selected, text } : undefined);
      timer = setTimeout(check, text ? 20000 : 45000);
    }
    void check();
    onCleanup(() => {
      active = false;
      clearTimeout(timer);
    });
  });
  return () => {
    const current = title();
    return current && current.visit === station() ? current.text : undefined;
  };
}
