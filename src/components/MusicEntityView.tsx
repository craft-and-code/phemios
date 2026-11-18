import { MusicGroupPage } from "./MusicGroupPage";
import { RelationsEntry } from "./RelationsEntry";
import { MusicBrainzContribution } from "./MusicBrainzContribution";
import { RecordingHero } from "./RecordingHero";
import { For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import {
  musicEntityLink,
  type MusicEntity,
  type MusicEntityKind,
  type MusicGroup,
  type GroupKind,
} from "../library/music-entity";
import {
  creditSourceLink,
  trackCreditDescription,
  type CreditDetails,
} from "../library/track-detail";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { Pagination } from "./Pagination";
import type { Album } from "../library/types";
import { TrackCreditsView } from "./TrackCreditsView";
import "./CatalogueRelations.css";

const titles = {
  work: "Œuvre",
  recording: "Enregistrement",
  "release-group": "Éditions de l’album",
  contributor: "Contributeur",
  participations: "Participations",
} as const;
const headings = {
  tracks: "Pistes dans la bibliothèque",
  recordings: "Enregistrements dans la bibliothèque",
  works: "Œuvres",
  parents: "Œuvres dont cette pièce fait partie",
  movements: "Mouvements dans la bibliothèque",
  editions: "Éditions dans la bibliothèque",
} as const;

export function MusicEntityView(props: {
  readGroup?: (kind: GroupKind, offset: number, revision?: string) => Promise<MusicGroup>;
  kind: MusicEntityKind;
  entity: MusicEntity;
  portrait?: JSX.Element;
  corrections?: JSX.Element;
  recordingAlbum?: Pick<Album, "reference" | "title"> | undefined;
  recordingCover?: JSX.Element;
  recordingCredits?: (CreditDetails & { reference: string; title: string }) | undefined;
  recordingCreditsLoading?: boolean | undefined;
  recordingCreditError?: string | undefined;
  creditAction?: JSX.Element;
  onOffset?: (offset: number) => void;
}) {
  const source = () =>
    creditSourceLink(
      props.kind === "contributor" || props.kind === "participations" ? "artist" : props.kind,
      props.entity.mbid ?? "",
    );
  const contributionMbid = () =>
    props.kind === "recording" && props.recordingCredits?.credit_status !== "untrusted" && source()
      ? props.entity.mbid
      : undefined;
  const isrcSearch = () => {
    const code = props.entity.isrc?.replace(/[\s-]/g, "").toUpperCase() ?? "";
    return /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(code)
      ? `https://musicbrainz.org/search?${new URLSearchParams({ query: `isrc:${code}`, type: "recording", method: "advanced" })}`
      : undefined;
  };
  return (
    <article class="page music-entity-page">
      <Show
        when={props.kind === "recording"}
        fallback={
          <>
            <p class="eyebrow">{t(titles[props.kind])}</p>
            <h1>{props.entity.title}</h1>
            {props.portrait}
            <div class="music-entity-actions">
              <RelationsEntry reference={props.entity.reference} />
            </div>
          </>
        }
      >
        <RecordingHero
          reference={props.entity.reference}
          title={props.entity.title}
          album={props.recordingAlbum}
          cover={props.recordingCover}
        />
        {props.portrait}
      </Show>
      <Show when={props.entity.isrc}>
        <p class="muted music-entity-isrc">
          ISRC ·{" "}
          <Show when={isrcSearch()} fallback={props.entity.isrc}>
            {(href) => (
              <a
                class="metadata-link"
                href={href()}
                target="_blank"
                rel="noreferrer"
                title={t("Chercher cet ISRC sur MusicBrainz")}
              >
                {props.entity.isrc}
              </a>
            )}
          </Show>
        </p>
      </Show>
      <Show when={props.entity.roles?.length}>
        <p>{props.entity.roles?.map((role) => trackCreditDescription({ role })).join(" · ")}</p>
      </Show>
      <Show when={source()}>
        {(url) => (
          <small>
            {t("Source :")}{" "}
            <a href={url()} target="_blank" rel="noreferrer">
              MusicBrainz
            </a>
          </small>
        )}
      </Show>
      <Show
        when={
          props.kind === "contributor" && !props.entity.groups.some((group) => group.items.length)
        }
      >
        <p class="muted">{t("Aucune contribution connue dans cette bibliothèque.")}</p>
      </Show>
      <Show when={props.entity.participations}>
        {(page) => (
          <>
            <Show when={props.entity.artist}>
              {(artist) => (
                <p>
                  <a class="metadata-link" href={musicEntityLink(artist())}>
                    {t("Voir la fiche de l’artiste")}
                  </a>
                </p>
              )}
            </Show>
            <Show when={!page().total}>
              <p class="muted">{t("Aucune contribution connue dans cette bibliothèque.")}</p>
            </Show>
            <For each={["album", "track"] as const}>
              {(kind) => {
                const items = () => page().items.filter((item) => item.kind === kind);
                return (
                  <Show when={items().length}>
                    <section class="catalogue-relation">
                      <h2>
                        {t(kind === "album" ? "Albums entièrement crédités" : "Pistes créditées")}
                      </h2>
                      <ul>
                        <For each={items()}>
                          {(item) => (
                            <li>
                              <a href={musicEntityLink(item.reference)}>
                                {item.title || item.reference}
                              </a>
                              <Show when={item.detail}>
                                <small>{item.detail}</small>
                              </Show>
                            </li>
                          )}
                        </For>
                      </ul>
                    </section>
                  </Show>
                );
              }}
            </For>
            <Show when={page().offset > 0 || page().total > page().limit}>
              <Pagination
                offset={page().offset}
                size={page().limit}
                total={page().total}
                count={page().items.length}
                onOffset={(offset) => props.onOffset?.(offset)}
              />
            </Show>
          </>
        )}
      </Show>
      <For each={props.entity.groups.filter((group) => group.items.length)}>
        {(group) => (
          <MusicGroupPage group={group} title={t(headings[group.kind])} read={props.readGroup} />
        )}
      </For>
      <Show
        when={
          props.recordingCredits ||
          props.recordingCreditsLoading ||
          props.recordingCreditError ||
          props.entity.external_credits?.length ||
          contributionMbid()
        }
      >
        <section>
          <h2>{t("Crédits")}</h2>
          <div class="recording-credit-actions">
            <Show when={contributionMbid()}>
              {(mbid) => (
                <MusicBrainzContribution
                  kind="recording"
                  title={props.entity.title}
                  mbid={mbid()}
                  credits={[
                    ...(props.recordingCredits?.credits ?? []),
                    ...(
                      props.recordingCredits?.external_credits ??
                      props.entity.external_credits ??
                      []
                    ).filter((credit) => !credit.work),
                  ]}
                />
              )}
            </Show>
            {props.creditAction}
          </div>
          <Show when={props.recordingCreditsLoading && !props.recordingCredits}>
            <PageLoader label={t("Chargement des crédits…")} />
          </Show>
          <Feedback error persistent message={props.recordingCreditError ?? ""} />
          <Show
            when={props.recordingCredits}
            fallback={
              <Show when={props.entity.external_credits?.length}>
                <TrackCreditsView credits={[]} externalCredits={props.entity.external_credits} />
              </Show>
            }
          >
            {(track) => (
              <>
                <Show when={track().credits.length}>
                  <p class="muted">
                    {t("Crédits locaux de la piste :")}{" "}
                    <a class="metadata-link" href={musicEntityLink(track().reference)}>
                      {track().title}
                    </a>
                  </p>
                </Show>
                <TrackCreditsView
                  credits={track().credits}
                  externalCredits={track().external_credits ?? props.entity.external_credits}
                  creditStatus={track().credit_status}
                />
              </>
            )}
          </Show>
        </section>
      </Show>
      <Show when={props.corrections}>
        <div class="catalogue-maintenance">{props.corrections}</div>
      </Show>
    </article>
  );
}
