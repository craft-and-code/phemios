import { isNative, openMtvPlayer, closeMtvPlayer } from "../platform/desktop";
import { batch, createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { MtvPlayerView } from "../components/MtvPlayerView";
import { EmptyState } from "../components/EmptyState";
import { readMtvCatalog, type MtvCatalog } from "../mtv/catalog";
import { createMtvSession } from "../mtv/session";
import { t } from "../i18n";
/** Only visiting MTV loads the public provider; no Aède identity, token or library data is shared. */
export function MtvPage() {
  const library = useLibrary(),
    identity = createMemo(() => ({
      owner: library.session(),
      source: library.source(),
      policy: library.parental.viewScope(),
    }));
  const allowed = createMemo(
    () =>
      !!library.session() &&
      library.parental.available() &&
      !library.session()?.account.parental_enabled &&
      !library.parental.status()?.policy.enabled,
  );
  const [catalog, setCatalog] = createSignal<MtvCatalog>(),
    [error, setError] = createSignal(""),
    [channel, setChannel] = createSignal("1stday"),
    [year, setYear] = createSignal<number>();
  const playerHost = isNative() ? { open: openMtvPlayer, close: closeMtvPlayer } : undefined;
  const session = createMtvSession({
    identity,
    allowed,
    prepare: async (current) => {
      library.radio.stop();
      library.podcast.pause();
      library.albumVideo.stop();
      await library.player.pauseForHandoff(current);
    },
    playing: () =>
      ["playing", "connecting"].includes(library.player.state().status) ||
      ["playing", "connecting"].includes(library.radio.status()) ||
      ["playing", "connecting"].includes(library.podcast.status()) ||
      library.albumVideo.status() === "playing",
  });
  createEffect(() => {
    identity();
    setCatalog(undefined);
    setError("");
    setChannel("1stday");
    setYear(undefined);
    if (!allowed()) return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    void readMtvCatalog(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setCatalog(value);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
  });
  onMount(() => void session.start());
  return (
    <Show
      when={allowed()}
      fallback={<EmptyState icon="tv">{t("MTV est indisponible pour ce compte.")}</EmptyState>}
    >
      <MtvPlayerView
        catalog={catalog()}
        playerHost={playerHost}
        channel={channel()}
        year={year()}
        active={session.active()}
        busy={session.busy()}
        error={session.error() || error()}
        onChannel={(value) => {
          batch(() => {
            setChannel(value);
            setYear(undefined);
          });
        }}
        onYear={setYear}
        onStart={() => void session.start()}
        onStop={session.stop}
      />
    </Show>
  );
}
