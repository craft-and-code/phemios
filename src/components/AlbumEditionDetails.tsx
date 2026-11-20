import { albumReleaseGroup, musicEntityLink } from "../library/music-entity";
import { createMemo, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { parseAlbumEdition } from "../library/album-edition";
import { AlbumEditionCard } from "./AlbumEditionCard";
import { TrackCreditsView } from "./TrackCreditsView";
import { Feedback } from "./Feedback";
import { MusicBrainzContribution } from "./MusicBrainzContribution";
import { RelationsEntry } from "./RelationsEntry";

/** Reuse the Album page's detail response; a malformed edition never hides its label links. */
export function AlbumEditionDetails(props: {
  reference: string;
  detail: unknown;
  title: string;
  artist: string;
  onYear: (year: number) => void;
  contribute?: boolean | undefined;
  editionActions?: JSX.Element;
}) {
  const parsed = createMemo(() => {
    if (props.detail === undefined) return {};
    try {
      return {
        edition: parseAlbumEdition(props.detail, props.reference),
        group: albumReleaseGroup(props.detail, props.reference),
      };
    } catch (failure) {
      return { error: failure instanceof Error ? failure.message : t("Édition Aède invalide.") };
    }
  });
  return (
    <>
      <Feedback error persistent message={parsed().error ?? ""} />
      <Show when={parsed().group}>
        {(group) => (
          <a class="metadata-link" href={musicEntityLink(group(), "release-group")}>
            {t("Voir les autres éditions de cet album")}
          </a>
        )}
      </Show>
      {props.editionActions}
      <Show when={parsed().edition}>
        {(edition) => (
          <AlbumEditionCard
            edition={edition()}
            title={props.title}
            artist={props.artist}
            onYear={props.onYear}
          />
        )}
      </Show>
      <div class="album-edition-actions">
        <RelationsEntry reference={props.reference} buttonStyle />
        <Show when={parsed().edition}>
          {(edition) => (
            <MusicBrainzContribution
              kind="release"
              title={props.title}
              mbid={edition().credit_status === "untrusted" ? null : edition().release_mbid}
              credits={[...edition().credits, ...(edition().external_credits ?? [])]}
              initiallyOpen={props.contribute}
            />
          )}
        </Show>
      </div>
      <Show when={parsed().edition}>
        {(edition) => (
          <Show when={edition().external_credits?.length}>
            <TrackCreditsView
              edition
              credits={edition().credits}
              externalCredits={edition().external_credits}
            />
          </Show>
        )}
      </Show>
    </>
  );
}
