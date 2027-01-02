import { batch, createEffect, createMemo, createSignal, onCleanup, Show, untrack } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { ejectCd, isNative, scanCd, openCdImage, identifyCd } from "../platform/desktop";
import type { OpticalMode } from "../dvd/model";
import { cdReference, cdPlaying, parseCd } from "../cd/model";
import { CdContent } from "../components/CdContent";
import { DvdHeader } from "../components/DvdHeader";
import { DvdContent } from "../components/DvdContent";
import { CdHeader } from "../components/CdHeader";
import { activateCdPlayback } from "../cd/transport";
import { createCdIdentification } from "../cd/identification";
import { t } from "../i18n";
/** Native optical discovery never connects to Aède or imports audio into the catalogue. */
export function CdPage() {
  const library = useLibrary(),
    player = library.player,
    dvd = library.dvd;
  const [mode, setMode] = createSignal<OpticalMode>(dvd.selection() ? dvd.mode() : "cd");
  const dvdMode = () => mode() !== "cd",
    bluray = () => mode() === "bluray";
  async function show(next: OpticalMode) {
    if (next === "cd") await dvd.stop();
    else await dvd.show(next);
    if (alive) setMode(next);
  }
  const [selected, setSelected] = createSignal("");
  const [opening, setOpening] = createSignal(false);
  const [ejecting, setEjecting] = createSignal(false),
    [refreshing, setRefreshing] = createSignal(false),
    [failure, setFailure] = createSignal("");
  let maintenance = 0;
  const nativeScope = { native: true };
  const read = createDiagnosticRead(
    () => (isNative() && !dvd.selection() ? nativeScope : false),
    async () => parseCd(await scanCd(!dvdMode() ? selected() || undefined : undefined)),
    { retainOnError: true },
  );
  const identification = createCdIdentification(() => read.current() ?? [], identifyCd);
  const drives = identification.drives;
  const active = createMemo(
    () => drives().find((d) => d.id === selected()) ?? drives().find((d) => d.disc) ?? drives()[0],
  );
  const dvdSource = () => dvd.sources().find((source) => source.id === dvd.sourceId());
  const physical = () =>
    drives().find((drive) => drive.id === dvdSource()?.drive && !drive.image) ??
    (active()?.image ? drives().find((drive) => !drive.image) : active());
  createEffect(() => {
    library.session();
    library.source();
    if (dvdMode() && isNative() && library.session()) void untrack(dvd.refreshSources);
  });
  // A Blu-ray is a folder: its view never touches the drive that the other views share.
  const target = () => (bluray() ? undefined : dvdMode() ? physical() : active());
  const cdReading = () =>
    player.isCd() && ["playing", "paused", "connecting"].includes(player.state().status);
  const maintenanceBusy = () =>
    opening() || ejecting() || refreshing() || read.pending() || dvd.busy() || player.busy();
  let alive = true;
  createEffect(() => player.setDiscTarget(dvdMode() ? undefined : (active()?.disc ?? undefined)));
  onCleanup(() => {
    alive = false;
    maintenance++;
    player.setDiscTarget(undefined);
  });
  // Also notice insertion without a manual Refresh or remount.
  // Keep the last empty view mounted; never probe during active/paused optical reading.
  const discovery = setInterval(() => {
    if (
      isNative() &&
      document.visibilityState === "visible" &&
      !read.pending() &&
      !opening() &&
      !ejecting() &&
      !refreshing() &&
      !bluray() &&
      !dvd.busy() &&
      !target()?.disc &&
      !dvd.selection() &&
      !cdReading()
    )
      void Promise.resolve(read.refetch()).then(() => {
        if (alive && dvdMode() && library.session() && !dvd.busy() && !dvd.reading())
          void dvd.refreshSources();
      });
  }, 5000);
  onCleanup(() => clearInterval(discovery));
  const discPlaying = () =>
    cdPlaying(target()?.disc?.token, player.state().reference, player.state().status);
  async function refresh() {
    if (!isNative() || maintenanceBusy() || cdReading() || dvd.reading()) return;
    const request = ++maintenance,
      shown = mode();
    setRefreshing(true);
    setFailure("");
    try {
      if (!bluray()) await read.refetch();
      if (alive && request === maintenance && shown !== "cd" && mode() === shown) {
        // Without a choice, refreshing the DVD view may adopt a mounted DVD; Blu-ray must not.
        if (!bluray() || dvd.selection()) await dvd.refresh();
        if (alive && request === maintenance && dvdMode()) await dvd.refreshSources();
      }
    } finally {
      if (alive && request === maintenance) setRefreshing(false);
    }
  }
  function cancelRefresh() {
    maintenance++;
    setRefreshing(false);
    read.cancel();
    identification.cancel();
    dvd.cancelRefresh();
  }
  async function openImage() {
    if (!isNative() || opening() || read.pending()) return;
    setOpening(true);
    setFailure("");
    try {
      const id = await openCdImage();
      if (alive && id) {
        setSelected(id);
        await read.refetch();
      }
    } catch (error) {
      if (alive)
        setFailure(
          error instanceof Error ? error.message : t("Ouverture de l’image CD impossible."),
        );
    } finally {
      if (alive) setOpening(false);
    }
  }
  async function eject() {
    if (
      !isNative() ||
      maintenanceBusy() ||
      discPlaying() ||
      dvd.playing() ||
      dvd.selection()?.media.status === "connecting"
    )
      return;
    if (dvdMode() && (dvd.selection() || dvdSource()?.ready)) return dvd.closeSource();
    const drive = target();
    if (!drive) return;
    setEjecting(true);
    setFailure("");
    try {
      const queueId = player.state().queue_id;
      const ownsDisc =
        !!drive.disc &&
        player.isCd() &&
        cdReference(player.queue()[0]?.reference ?? "")?.token === drive.disc.token;
      const drives = parseCd(await ejectCd(drive.id));
      if (!alive) return;
      batch(() => {
        setSelected("");
        read.acceptWrite(nativeScope, drives);
      });
      if (ownsDisc && player.isCd() && !player.busy() && player.state().queue_id === queueId)
        await player.clearQueue();
    } catch (error) {
      if (alive)
        setFailure(error instanceof Error ? error.message : t("Éjection du CD impossible."));
    } finally {
      if (alive) setEjecting(false);
    }
  }
  return (
    <section class="page result-page cd-page">
      <Show
        when={dvdMode()}
        fallback={
          <>
            <CdHeader
              onMode={show}
              drive={active()}
              native={isNative()}
              opening={opening()}
              ejecting={ejecting()}
              pending={read.pending() || refreshing()}
              loading={read.loading() || refreshing()}
              reading={cdReading() || dvd.reading()}
              discPlaying={discPlaying()}
              transportBusy={player.busy() || dvd.busy()}
              onOpen={() => void openImage()}
              onEject={() => void eject()}
              onRefresh={refresh}
              onCancel={cancelRefresh}
            />
            <CdContent
              drives={drives()}
              selected={active()?.id ?? ""}
              identification={identification.message(active()?.disc?.token)}
              busy={read.loading() && !read.current()}
              error={failure() || read.error() || ""}
              native={isNative()}
              playing={player.state().reference}
              playbackStatus={player.state().status}
              canPlay={!!active()?.disc && player.canStart(active()?.disc?.tracks[0]?.reference)}
              transportBusy={player.busy() || opening() || read.pending()}
              ejecting={ejecting()}
              onSelect={setSelected}
              onPlay={(index) => {
                if (!opening() && !ejecting() && !read.pending())
                  return activateCdPlayback(player, active()?.disc ?? undefined, index);
              }}
            />
          </>
        }
      >
        <DvdHeader
          mode={bluray() ? "bluray" : "dvd"}
          native={isNative()}
          busy={maintenanceBusy()}
          opening={dvd.opening()}
          drive={target()}
          discAvailable={dvdSource()?.ready}
          image={bluray() || (!!dvdSource() && dvdSource()!.kind !== "disc")}
          selected={!!dvd.selection() || !!dvdSource()?.ready}
          reading={cdReading() || dvd.reading()}
          playing={discPlaying() || dvd.playing() || dvd.selection()?.media.status === "connecting"}
          ejecting={ejecting() || dvd.ejecting()}
          refreshing={refreshing() || dvd.refreshing() || read.loading()}
          onEject={eject}
          onRefresh={refresh}
          onCancelRefresh={cancelRefresh}
          onOpen={(kind) => (kind === "disc" && !!dvdSource() ? dvd.playSource() : dvd.open(kind))}
          onMode={show}
        />
        <DvdContent
          mode={bluray() ? "bluray" : "dvd"}
          sources={dvd.sources()}
          selected={dvd.sourceId()}
          onSelect={dvd.choose}
          onPlay={dvd.playSource}
          media={dvd.selection()?.media}
          busy={dvd.busy()}
          error={failure() || read.error() || dvd.error()}
          onCommand={dvd.control}
        />
      </Show>
    </section>
  );
}
