import { createMemo, For, Show } from "solid-js";
import { copyText } from "../platform/clipboard";
import { PlaybackCoverDetails } from "./PlaybackCoverDetails";
import { ShareNowPlaying } from "./ShareNowPlaying";
import { Artwork } from "./Artwork";
import { useLibrary } from "../library/context";
import { createCatalogDetail } from "../library/catalog-detail";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "../library/sources";
import { parseTrackDetail } from "../library/track-detail";
import { albumLabels } from "../library/album-metadata";
import { trackDuration } from "../library/detail-format";
import { cdReference } from "../cd/model";
import { t } from "../i18n";
import { observedPlaybackMode, playbackModeLabel } from "../library/playback-display";
/** Optional metadata acquisition begins only after choosing this presentation; no playback is changed. */
export function PlaybackDetails(props: { onYear: (year: number) => void }) {
  const library = useLibrary(),
    player = library.player;
  const reference = createMemo(() => player.current()?.reference ?? "");
  const detail = createCatalogDetail(
    () => (reference().startsWith("track:") && !cdReference(reference()) ? reference() : undefined),
    () => library.sessionFor(reference()),
    async (ref, owner) =>
      parseTrackDetail(
        await requestAede("/api/v1/track", { ref }, "GET", null, referenceSource(ref), owner),
        ref,
      ),
  );
  const album = createMemo(() => player.current()?.album);
  const labelReference = createMemo(() =>
    !cdReference(reference()) ? album()?.reference : undefined,
  );
  const labels = createCatalogDetail(
    labelReference,
    () => library.sessionFor(labelReference() ?? ""),
    (ref, owner, admission) => albumLabels(ref, { owner, current: admission.current }),
  );
  const shown = (value: number | null | undefined, unit: string) =>
    value == null ? t("Inconnu") : `${value} ${unit}`;
  const yearValue = (
    <Show when={album()?.year != null} fallback={t("Inconnu")}>
      <button class="metadata-link" onClick={() => props.onYear(album()!.year!)}>
        {album()?.year}
      </button>
    </Show>
  );
  const labelsValue = (
    <Show
      when={labels.current()?.length}
      fallback={labels.pending() ? t("Chargement…") : t("Non renseigné")}
    >
      <For each={labels.current()}>
        {(label, index) => (
          <>
            <Show when={index()}> · </Show>
            <a class="metadata-link" href={`#/label/${encodeURIComponent(label.reference)}`}>
              {label.name}
            </a>
          </>
        )}
      </For>
    </Show>
  );
  const radio = createMemo(() => !!player.current()?.radio);
  const mode = createMemo(() => (radio() ? undefined : observedPlaybackMode(player.state())));
  const facts = () => [
    { label: t("Année"), value: yearValue },
    { label: t("Labels"), value: labelsValue },
    { label: t("Format source"), value: detail.current()?.properties.codec ?? t("Inconnu") },
    { label: t("Fréquence source"), value: shown(detail.current()?.properties.sample_rate, "Hz") },
    { label: t("Précision source"), value: shown(detail.current()?.properties.bit_depth, "bits") },
    { label: t("Canaux source"), value: shown(detail.current()?.properties.channels, "") },
    {
      label: t("Fréquence de sortie"),
      value: shown(radio() ? null : player.state().sample_rate || null, "Hz"),
    },
    { label: t("Durée"), value: trackDuration(player.state().duration_ms) },
    {
      label: t("Sortie"),
      value: radio()
        ? t("Non renseigné")
        : player.state().device === "@hqplayer"
          ? "HQPlayer"
          : (player.outputs().find((output) => output.id === player.state().device)?.name ??
            (player.state().device ? t("Sortie inconnue") : t("Sortie système"))),
    },
    { label: t("Mode de lecture"), value: playbackModeLabel(mode()) },
  ];
  return (
    <PlaybackCoverDetails
      renderShare={(card) => (
        <ShareNowPlaying {...card} onCopy={(text) => copyText(Promise.resolve(text))} />
      )}
      reference={reference()}
      title={player.current()?.title ?? ""}
      artist={player.current()?.artist ?? ""}
      artistReference={album()?.artist ?? undefined}
      album={album()?.title ?? ""}
      albumReference={album()?.reference}
      image={
        player.current()?.album
          ? library.image(player.current()!.album!.reference, "cover")
          : undefined
      }
      artwork={player.current()?.album ? <Artwork album={player.current()!.album!} /> : undefined}
      facts={facts()}
      credits={detail.current()?.credits ?? []}
      externalCredits={detail.current()?.external_credits}
      creditStatus={detail.current()?.credit_status}
      levels={player.state().levels}
      meterMode={library.playbackMeter.mode()}
      ppmLevels={player.state().ppm_levels}
      mono={detail.current()?.properties.channels === 1}
      playing={player.state().status === "playing"}
      metersAvailable={
        !radio() && !["dop", "bit-perfect", "hqplayer"].includes(mode() ?? player.policy())
      }
      clipping={(player.state().protection?.input_peak_dbtp ?? -Infinity) > 0}
      loading={detail.pending()}
      error={detail.error() || labels.error()}
    />
  );
}
