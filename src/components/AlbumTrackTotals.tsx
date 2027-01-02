import { createMemo, Show } from "solid-js";
import type { AlbumTrack } from "../library/album-tracks";
import { includedSourceBytes, type AlbumStorage as Storage } from "../library/album-storage";
import { t } from "../i18n";
import { discLabel as discLabelFor } from "../library/album-credit";
import { TrackDurationTotal } from "./TrackDurationTotal";
import { AlbumStorage } from "./AlbumStorage";

/** Full edition facts remain visible beside owner-selected totals, without dividing shared images. */
export function AlbumTrackTotals(props: {
  tracks: readonly AlbumTrack[] | undefined;
  storage: Storage | undefined;
  discs: readonly { disc: number | null }[];
  disc: number | null | undefined;
  programmes?: boolean | undefined;
  excluded: (reference: string) => boolean;
}) {
  const included = createMemo(
    () => props.tracks?.filter((row) => !props.excluded(row.reference)) ?? [],
  );
  const boxset = () => props.discs.length > 1;
  const displayedDisc = () => (props.disc === undefined ? props.discs[0]?.disc : props.disc);
  const discTracks = createMemo(() =>
    (props.tracks ?? []).filter(
      (row) => (row.disc_no && row.disc_no > 0 ? row.disc_no : null) === displayedDisc(),
    ),
  );
  const includedDisc = createMemo(() =>
    discTracks().filter((row) => !props.excluded(row.reference)),
  );
  const discLabel = () => discLabelFor(displayedDisc() ?? null, props.programmes === true);
  const hasAlbumExclusions = () => included().length < (props.tracks?.length ?? 0);
  const showDisc = () => props.disc !== undefined;
  const showIncludedDisc = () => showDisc() && includedDisc().length < discTracks().length;
  return (
    <Show when={props.tracks?.length}>
      <div class="album-track-totals" data-boxset={boxset() ? "" : undefined}>
        <div>
          <div class="album-track-total-row">
            <TrackDurationTotal tracks={props.tracks} />
            <AlbumStorage storage={props.storage} label={t("Poids total")} />
          </div>
          <Show when={boxset()}>
            {/* Retain the second line while all discs are selected. */}
            <div
              class="album-track-total-row"
              style={{ visibility: showDisc() ? "visible" : "hidden" }}
              aria-hidden={!showDisc()}
            >
              <TrackDurationTotal tracks={discTracks()} label={discLabel()} />
              <AlbumStorage
                storage={props.storage}
                disc={displayedDisc()}
                label={t("Poids · {0}", discLabel())}
              />
            </div>
          </Show>
        </div>
        <div>
          {/* Keep inclusion changes within their own column in a boxset. */}
          <div
            class="album-track-total-row album-track-included-row"
            style={{ visibility: hasAlbumExclusions() ? "visible" : "hidden" }}
            aria-hidden={!hasAlbumExclusions()}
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
          <Show when={boxset()}>
            <div
              class="album-track-total-row"
              style={{ visibility: showIncludedDisc() ? "visible" : "hidden" }}
              aria-hidden={!showIncludedDisc()}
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
      </div>
    </Show>
  );
}
