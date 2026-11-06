import { createMemo, For, Show } from "solid-js";
import { PlaybackCoverDetails } from "./PlaybackCoverDetails";
import { Artwork } from "./Artwork";
import { useLibrary } from "../library/context";
import { createCatalogDetail } from "../library/catalog-detail";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "../library/sources";
import { parseTrackDetail } from "../library/track-detail";
import { albumLabels } from "../library/album-metadata";
import { trackDuration } from "../library/detail-format";
import { cdReference } from "../cd/model";
import { t } from "../i18n";
/** Optional metadata acquisition begins only after choosing this presentation; no playback is changed. */
export function PlaybackDetails(props: { onYear: (year: number) => void }) {
  const library = useLibrary(),
    player = library.player;
  const reference = createMemo(() => player.current()?.reference ?? "");
  const detail = createCatalogDetail(
    () => (reference() && !cdReference(reference()) ? reference() : undefined),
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
  const scope = createMemo(() =>
    player.policy() === "dsp"
      ? {
          reference: reference(),
          owner: library.sessionFor(reference()),
          settings: player.dsp(),
          revision: player.profileRevision(),
        }
      : false,
  );
  const profile = createDiagnosticRead(
    scope,
    async () => JSON.parse(await player.readProfile()) as Record<string, unknown>,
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
  const facts = () => [
    { label: t("Année"), value: yearValue },
    { label: t("Labels"), value: labelsValue },
    { label: t("Format source"), value: detail.current()?.properties.codec ?? t("Inconnu") },
    { label: t("Fréquence source"), value: shown(detail.current()?.properties.sample_rate, "Hz") },
    { label: t("Précision source"), value: shown(detail.current()?.properties.bit_depth, "bits") },
    { label: t("Canaux source"), value: shown(detail.current()?.properties.channels, "") },
    { label: t("Fréquence de sortie"), value: shown(player.state().sample_rate || null, "Hz") },
    { label: t("Durée"), value: trackDuration(player.state().duration_ms) },
    {
      label: t("Sortie"),
      value:
        player.state().device === "@hqplayer"
          ? "HQPlayer"
          : (player.outputs().find((output) => output.id === player.state().device)?.name ??
            (player.state().device ? t("Sortie inconnue") : t("Sortie système"))),
    },
    {
      label: t("Mode de lecture"),
      value:
        player.policy() === "dsp"
          ? "DSP"
          : player.policy() === "dop"
            ? "DSD via DoP"
            : player.policy() === "bit-perfect"
              ? t("PCM entier")
              : t("Sans DSP"),
    },
  ];
  const effects = () => {
    if (player.policy() !== "dsp") return [];
    const p = profile.current(),
      feedback = player.state().dsp_feedback,
      items: string[] = [];
    if (feedback?.source_gain_db != null)
      items.push(`${t("Gain source actif")} : ${feedback.source_gain_db.toFixed(1)} dB`);
    if (feedback?.limiter)
      items.push(
        `${t("Limiteur true peak")} · ${t("Réduction")} ${feedback.limiter.reduction_db.toFixed(1)} dB`,
      );
    if (p) {
      const eq = p.equalizer as { enabled?: boolean; band_count?: number } | undefined;
      if (eq?.enabled) items.push(`${t("Profil EQ")} · ${eq.band_count ?? "?"} ${t("bandes")}`);
      if (typeof p.crossfeed === "number" && p.crossfeed > 0)
        items.push(`${t("Crossfeed casque")} · ${Math.round(p.crossfeed * 100)} %`);
      if (p.impulse) items.push(t("Convolution du profil"));
      items.push(
        `${t("Réglages du profil")} : ${t("Graves")} ${player.dsp().bass} dB · ${t("Aigus")} ${player.dsp().treble} dB · ${t("Préamplification")} ${player.dsp().preamp} dB`,
      );
      items.push(
        `${t("Normalisation")} : ${player.dsp().normalize === "album" ? t("Album") : player.dsp().normalize === "track" ? t("Piste") : t("Désactivée")}`,
      );
    }
    return items;
  };
  return (
    <PlaybackCoverDetails
      reference={reference()}
      title={player.current()?.title ?? ""}
      artist={player.current()?.artist ?? ""}
      album={player.current()?.album?.title ?? ""}
      artwork={player.current()?.album ? <Artwork album={player.current()!.album!} /> : undefined}
      facts={facts()}
      credits={detail.current()?.credits ?? []}
      externalCredits={detail.current()?.external_credits}
      creditStatus={detail.current()?.credit_status}
      levels={player.state().levels}
      mono={detail.current()?.properties.channels === 1}
      playing={player.state().status === "playing"}
      metersAvailable={
        !["dop", "bit-perfect"].includes(player.policy()) && player.state().device !== "@hqplayer"
      }
      clipping={(player.state().protection?.input_peak_dbtp ?? -Infinity) > 0}
      effects={effects()}
      loading={detail.pending()}
      error={detail.error() || labels.error() || profile.error()}
    />
  );
}
