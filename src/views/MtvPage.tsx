import { createMtvDisplay } from "../mtv/display";
import { createMtvWindow } from "../mtv/window";
import {
  isNative,
  getRuntimeInfo,
  openMtvPlayer,
  closeMtvPlayer,
  closeMtvWindow,
  focusMtvWindow,
} from "../platform/desktop";
import { createEffect, createMemo, createSignal, onCleanup, on, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { MtvPlayerView } from "../components/MtvPlayerView";
import { EmptyState } from "../components/EmptyState";
import { readMtvCatalog, type MtvCatalog } from "../mtv/catalog";
import { t } from "../i18n";
/** Only visiting MTV loads the public provider; no Aède identity, token or library data is shared. */
export function MtvPage(props: { visible: boolean }) {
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
  const session = library.mtv;
  const popup = createMtvWindow({
    identity,
    onClose: session.stop,
    host: isNative()
      ? {
          prepare: async () => {
            if (!(await getRuntimeInfo()).capabilities?.includes("mtv_detached_window_v1"))
              throw Error(t("Redémarrez Phémios avec la fenêtre MTV mise à jour."));
          },
          close: closeMtvWindow,
          focus: focusMtvWindow,
        }
      : undefined,
  });
  const display = createMtvDisplay({
    visible: () => props.visible,
    allowed,
    session,
    popup,
    fail: setError,
  });
  createEffect(() => {
    if (!allowed()) void popup.close().catch((failure) => setError(String(failure)));
  });

  createEffect(() => {
    identity();
    setCatalog(undefined);
    setError("");
    setChannel("1stday");
    setYear(undefined);
  });
  createEffect(() => {
    if (!props.visible || !allowed() || catalog()) return;
    identity();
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
  createEffect(
    on([() => props.visible, allowed], ([visible, enabled]) => {
      if (visible && enabled) void session.visit();
    }),
  );
  return (
    <Show
      when={allowed()}
      fallback={
        <Show when={props.visible}>
          <EmptyState icon="tv">{t("MTV est indisponible pour ce compte.")}</EmptyState>
        </Show>
      }
    >
      <MtvPlayerView
        visible={props.visible}
        videoWindow={popup.target()}
        bookmark={session.bookmark()}
        displayRevision={session.displayRevision()}
        onBookmark={session.captureBookmark}
        catalog={catalog()}
        playerHost={playerHost}
        channel={channel()}
        year={year()}
        active={session.active()}
        paused={session.paused()}
        busy={display.moving() || session.busy()}
        error={session.error() || error() || popup.error()}
        onPause={session.pause}
        onState={session.observe}
        onChannel={(value) => {
          void session.start(() => {
            setChannel(value);
            setYear(undefined);
            session.captureBookmark(undefined);
          });
        }}
        onYear={(value) => {
          void session.start(() => {
            setYear(value);
            session.captureBookmark(undefined);
          });
        }}
        onStart={() => {
          if (!display.moving()) void session.start();
        }}
        onStop={session.stop}
      />
    </Show>
  );
}
