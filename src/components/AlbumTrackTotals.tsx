import { createMemo, Show } from "solid-js";
import type { AlbumTrack } from "../library/album-tracks";
import { includedSourceBytes, type AlbumStorage as Storage } from "../library/album-storage";
import { t } from "../i18n";
import { TrackDurationTotal } from "./TrackDurationTotal";
import { AlbumStorage } from "./AlbumStorage";

/** Full edition facts remain visible beside owner-selected totals, without dividing shared images. */
export function AlbumTrackTotals(props: {
  tracks: readonly AlbumTrack[] | undefined;
  storage: Storage | undefined;
  disc: number | null | undefined;
  excluded: (reference: string) => boolean;
}) {
  const included = createMemo(
    () => props.tracks?.filter((row) => !props.excluded(row.reference)) ?? [],
  );
  const discTracks = createMemo(() =>
    (props.tracks ?? []).filter(
      (row) => (row.disc_no && row.disc_no > 0 ? row.disc_no : null) === props.disc,
    ),
  );
  const includedDisc = createMemo(() =>
    discTracks().filter((row) => !props.excluded(row.reference)),
  );
  const discLabel = () =>
    props.disc === null ? t("Disque non renseigné") : t("CD {0}", props.disc);
  return (
    <Show when={props.tracks?.length}>
      <div class="album-track-totals">
        <div class="album-track-total-row">
          <TrackDurationTotal tracks={props.tracks} />
          <AlbumStorage storage={props.storage} label={t("Poids total")} />
        </div>
        {/* Retain the row's intrinsic footprint so exclusions cannot shift the heading or toolbar. */}
        <div
          class="album-track-total-row album-track-included-row"
          style={{ visibility: included().length < props.tracks!.length ? "visible" : "hidden" }}
          aria-hidden={included().length === props.tracks!.length}
        >
          <TrackDurationTotal
            tracks={included()}
            showEmpty
            label={t("Durée des pistes incluses")}
          />
          <AlbumStorage
            bytes={includedSourceBytes(included())}
            label={t("Poids des pistes incluses")}
          />
        </div>
        <Show when={props.disc !== undefined}>
          <div class="album-track-total-row">
            <TrackDurationTotal tracks={discTracks()} label={discLabel()} />
            <AlbumStorage
              storage={props.storage}
              disc={props.disc}
              label={t("Poids · {0}", discLabel())}
            />
          </div>
          <div
            class="album-track-total-row"
            style={{
              visibility: includedDisc().length < discTracks().length ? "visible" : "hidden",
            }}
            aria-hidden={includedDisc().length === discTracks().length}
          >
            <TrackDurationTotal
              tracks={includedDisc()}
              showEmpty
              label={t("{0} · pistes incluses", discLabel())}
            />
            <AlbumStorage
              bytes={includedSourceBytes(includedDisc())}
              label={t("Poids · {0} · pistes incluses", discLabel())}
            />
          </div>
        </Show>
      </div>
    </Show>
  );
}
