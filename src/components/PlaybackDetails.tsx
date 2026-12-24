import { createMemo, For, Show, type JSX } from "solid-js";
import { copyText } from "../platform/clipboard";
import { useViewSession } from "../navigation/ViewSession";
import { PlaybackCoverDetails } from "./PlaybackCoverDetails";
import { ShareNowPlaying } from "./ShareNowPlaying";
import { Artwork } from "./Artwork";
import { useLibrary } from "../library/context";
import { createCatalogDetail } from "../library/catalog-detail";
import type { TrackDetail } from "../library/track-detail";
import { albumLabels } from "../library/album-metadata";
import { trackDuration } from "../library/detail-format";
import { cdReference } from "../cd/model";
import { t } from "../i18n";
import { observedPlaybackMode, playbackModeLabel } from "../library/playback-display";
/** This presentation reuses the active track detail and reads the album labels on demand. */
export function PlaybackDetails(props: {
  onYear: (year: number) => void;
  detail: ReturnType<typeof createCatalogDetail<TrackDetail>>;
  badges?: JSX.Element;
  presentationOnly?: boolean | undefined;
}) {
  const library = useLibrary(),
    player = library.player;
  const [scroll, setScroll] = useViewSession().playbackScroll;
  const reference = createMemo(() => player.current()?.reference ?? "");
  const detail = props.detail;
  const album = createMemo(() => player.current()?.album);
  const genre = createMemo(() => {
    const trackGenres = Object.entries(detail.current()?.tags ?? {})
      .filter(([name]) => name.toLowerCase() === "genre")
      .flatMap(([, values]) => values.map((value) => value.trim()).filter(Boolean));
    return [...new Set(trackGenres.length ? trackGenres : (album()?.tags ?? []))].join(" · ");
  });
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
  const mode = createMemo(() => (radio() ? undefined : observedPlaybackMode(player.visualState())));
  const facts = () => [
    { label: t("Année"), value: yearValue },
    { label: t("Labels"), value: labelsValue },
    { label: t("Format source"), value: detail.current()?.properties.codec ?? t("Inconnu") },
    { label: t("Fréquence source"), value: shown(detail.current()?.properties.sample_rate, "Hz") },
    { label: t("Précision source"), value: shown(detail.current()?.properties.bit_depth, "bits") },
    { label: t("Canaux source"), value: shown(detail.current()?.properties.channels, "") },
    {
      label: t("Fréquence de sortie"),
      value: shown(radio() ? null : player.visualState().sample_rate || null, "Hz"),
    },
    { label: t("Durée"), value: trackDuration(player.visualState().duration_ms) },
    {
      label: t("Sortie"),
      value: radio()
        ? t("Non renseigné")
        : player.visualState().device === "@hqplayer"
          ? "HQPlayer"
          : (player.outputs().find((output) => output.id === player.visualState().device)?.name ??
            (player.visualState().device ? t("Sortie inconnue") : t("Sortie système"))),
    },
    { label: t("Mode de lecture"), value: playbackModeLabel(mode()) },
  ];
  return (
    <PlaybackCoverDetails
      scroll={{ value: scroll(), publish: props.presentationOnly ? undefined : setScroll }}
      renderShare={(card) => (
        <ShareNowPlaying {...card} onCopy={(text) => copyText(Promise.resolve(text))} />
      )}
      reference={reference()}
      title={player.current()?.title ?? ""}
      artist={player.current()?.artist ?? ""}
      artistReference={album()?.artist ?? undefined}
      album={album()?.title ?? ""}
      albumReference={album()?.reference}
      genre={genre()}
      badges={props.badges}
      image={album() ? library.image(album()!.reference, "cover") : undefined}
      artwork={<Show when={album()}>{(current) => <Artwork album={current()} />}</Show>}
      facts={facts()}
      credits={detail.current()?.credits ?? []}
      externalCredits={detail.current()?.external_credits}
      creditStatus={detail.current()?.credit_status}
      levels={player.visualState().levels}
      meterMode={library.playbackMeter.mode()}
      ppmLevels={player.visualState().ppm_levels}
      mono={detail.current()?.properties.channels === 1}
      playing={player.visualState().status === "playing"}
      metersAvailable={
        !radio() && !["dop", "bit-perfect", "hqplayer"].includes(mode() ?? player.policy())
      }
      clipping={(player.visualState().protection?.input_peak_dbtp ?? -Infinity) > 0}
      loading={detail.pending()}
      error={detail.error() || labels.error()}
    />
  );
}
