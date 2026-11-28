import { batch, createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { ejectCd, isNative, scanCd, openCdImage, identifyCd } from "../platform/desktop";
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
  const [dvdMode, setDvdMode] = createSignal(!!dvd.selection());
  const [selected, setSelected] = createSignal("");
  const [opening, setOpening] = createSignal(false);
  const [ejecting, setEjecting] = createSignal(false),
    [failure, setFailure] = createSignal("");
  const nativeScope = { native: true };
  const read = createDiagnosticRead(
    () => (isNative() && !dvdMode() && !dvd.selection() ? nativeScope : false),
    async () => parseCd(await scanCd(selected() || undefined)),
    { retainOnError: true },
  );
  const identification = createCdIdentification(() => read.current() ?? [], identifyCd);
  const drives = identification.drives;
  const active = createMemo(
    () => drives().find((d) => d.id === selected()) ?? drives().find((d) => d.disc) ?? drives()[0],
  );
  let alive = true;
  createEffect(() => player.setDiscTarget(active()?.disc ?? undefined));
  onCleanup(() => {
    alive = false;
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
      !active()?.disc &&
      !dvd.selection() &&
      !dvdMode() &&
      !(player.isCd() && ["playing", "paused", "connecting"].includes(player.state().status))
    )
      read.refetch();
  }, 5000);
  onCleanup(() => clearInterval(discovery));
  const discPlaying = () =>
    cdPlaying(active()?.disc?.token, player.state().reference, player.state().status);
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
    const drive = active();
    if (!drive || opening() || ejecting() || read.pending() || discPlaying() || player.busy())
      return;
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
              onDvd={() => setDvdMode(true)}
              drive={active()}
              native={isNative()}
              opening={opening()}
              ejecting={ejecting()}
              pending={read.pending()}
              loading={read.loading()}
              reading={
                player.isCd() && ["playing", "paused", "connecting"].includes(player.state().status)
              }
              discPlaying={discPlaying()}
              transportBusy={player.busy()}
              onOpen={() => void openImage()}
              onEject={() => void eject()}
              onRefresh={read.refetch}
              onCancel={() => {
                read.cancel();
                identification.cancel();
              }}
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
          native={isNative()}
          busy={dvd.busy()}
          opening={dvd.opening()}
          selected={!!dvd.selection()}
          reading={dvd.reading()}
          playing={dvd.playing() || dvd.selection()?.media.status === "connecting"}
          ejecting={dvd.ejecting()}
          refreshing={dvd.refreshing()}
          onEject={dvd.eject}
          onRefresh={dvd.refresh}
          onCancelRefresh={dvd.cancelRefresh}
          onOpen={dvd.open}
          onCd={() => dvd.stop().then(() => setDvdMode(false))}
        />
        <DvdContent
          media={dvd.selection()?.media}
          busy={dvd.busy()}
          error={dvd.error()}
          onPause={dvd.pause}
          onResume={dvd.resume}
          onStop={dvd.stop}
          onCommand={dvd.control}
        />
      </Show>
    </section>
  );
}
