import { musicEntityLink } from "../library/music-entity";
import { createMemo, For, Show } from "solid-js";
import { t } from "../i18n";
import {
  trackCreditDescription,
  trackCreditLink,
  creditSourceLink,
  type CreditStatus,
  type TrackCredit,
  type ExternalTrackCredit,
} from "../library/track-detail";
import "./TrackCreditsView.css";
function CreditRow(props: { credit: TrackCredit | ExternalTrackCredit }) {
  const person = () =>
    props.credit.credited_as ||
    props.credit.name ||
    ("artist_mbid" in props.credit ? props.credit.artist_mbid : "") ||
    t("Non renseigné");
  const target = () =>
    trackCreditLink(props.credit) ??
    ("contributor" in props.credit && props.credit.contributor
      ? musicEntityLink(props.credit.contributor.reference, "contributor")
      : undefined);
  const musicbrainz = () => props.credit.source === "musicbrainz";
  const source = () => (musicbrainz() ? "MusicBrainz" : props.credit.source);
  const sourceUrl = () =>
    musicbrainz() && "artist_mbid" in props.credit
      ? creditSourceLink("artist", props.credit.artist_mbid)
      : undefined;
  const work = () => ("work" in props.credit ? props.credit.work : null);
  return (
    <li>
      <strong>
        <Show when={target()} fallback={person()}>
          {(href) => <a href={href()}>{person()}</a>}
        </Show>
      </strong>
      <span class="track-credit-role">{trackCreditDescription(props.credit)}</span>
      <Show when={work()}>
        {(composition) => (
          <small class="track-credit-work">
            {t("Œuvre :")}{" "}
            <Show
              when={composition().reference}
              fallback={composition().title || composition().mbid}
            >
              {(ref) => (
                <a href={musicEntityLink(ref())}>{composition().title || composition().mbid}</a>
              )}
            </Show>
          </small>
        )}
      </Show>
      <small>
        {t("Source :")}{" "}
        <Show when={sourceUrl()} fallback={source()}>
          {(url) => (
            <a href={url()} target="_blank" rel="noreferrer">
              {source()}
            </a>
          )}
        </Show>
      </small>
    </li>
  );
}
function creditNotice(status: CreditStatus | undefined, edition: boolean) {
  if (edition && status === "empty") return "";
  if (edition && status === "unidentified")
    return t("Cette édition n’a pas d’identifiant MusicBrainz.");
  if (edition && status === "waiting") return t("Crédits de l’édition à récupérer.");
  switch (status) {
    case "waiting":
      return t(
        "Crédits pas encore récupérés. Utilisez « Récupérer les crédits » pour cette piste.",
      );
    case "unidentified":
      return t(
        "Il manque l’identifiant MusicBrainz de cet enregistrement pour récupérer ses crédits.",
      );
    case "untrusted":
      return t("La source de ces crédits n’est pas validée.");
    case "empty":
      return t("MusicBrainz n’a fourni aucun crédit pour cet enregistrement.");
    case "hidden":
      return t("Des crédits ont été récupérés, mais aucun n’est affichable.");
    default:
      return t("Aucun crédit enrichi disponible pour cet enregistrement.");
  }
}
const groups = [
  { key: "performance", label: "Interprétation" },
  { key: "writing", label: "Composition et œuvre" },
  { key: "production", label: "Production et son" },
  { key: "art", label: "Visuels" },
  { key: "other", label: "Autres crédits" },
] as const;

function group(credit: TrackCredit | ExternalTrackCredit): (typeof groups)[number]["key"] {
  const role = credit.role.trim().toLowerCase();
  if (
    ("work" in credit && credit.work) ||
    ["composer", "lyricist", "writer", "arranger", "orchestrator"].includes(role)
  )
    return "writing";
  if (
    [
      "producer",
      "executive producer",
      "co-producer",
      "engineer",
      "recording engineer",
      "mixing engineer",
      "mastering engineer",
      "assistant engineer",
      "mixer",
      "mix",
      "mastering",
      "remixer",
      "editor",
    ].includes(role)
  )
    return "production";
  if (["art direction", "design", "illustration", "photography", "cover art"].includes(role))
    return "art";
  if (
    [
      "main",
      "featured",
      "performer",
      "instrument",
      "vocal",
      "vocals",
      "guitar",
      "drums",
      "keyboard",
      "bass guitar",
      "conductor",
      "orchestra",
    ].includes(role)
  )
    return "performance";
  return "other";
}
function CreditList(props: {
  credits: readonly (TrackCredit | ExternalTrackCredit)[];
  compact?: boolean | undefined;
}) {
  const sections = createMemo(() =>
    groups
      .map((entry) => ({
        ...entry,
        credits: props.credits.filter((credit) => group(credit) === entry.key),
      }))
      .filter((entry) => entry.credits.length),
  );
  return (
    <Show
      when={!props.compact}
      fallback={
        <ul class="track-credit-list">
          <For each={props.credits}>{(credit) => <CreditRow credit={credit} />}</For>
        </ul>
      }
    >
      <div class="credit-billings">
        <For each={sections()}>
          {(section) => (
            <section class="credit-billing">
              <h3>{t(section.label)}</h3>
              <ul class="track-credit-list">
                <For each={section.credits}>{(credit) => <CreditRow credit={credit} />}</For>
              </ul>
            </section>
          )}
        </For>
      </div>
    </Show>
  );
}

/** Display enriched credits first; the local facts stay available without mixing their sources. */
export function TrackCreditsView(props: {
  credits: readonly TrackCredit[];
  externalCredits?: readonly ExternalTrackCredit[] | undefined;
  creditStatus?: CreditStatus | undefined;
  edition?: boolean;
  compact?: boolean;
}) {
  const showLocal = () => !props.edition && props.credits.length > 0;
  const local = () => <CreditList credits={props.credits} compact={props.compact} />;
  const notice = () => creditNotice(props.creditStatus, props.edition === true);
  return (
    <Show
      when={
        props.externalCredits === undefined ||
        props.externalCredits.length ||
        showLocal() ||
        notice()
      }
    >
      <div class="track-credits-view" classList={{ "credit-poster": !props.compact }}>
        <Show
          when={props.externalCredits?.length}
          fallback={
            <>
              <Show when={showLocal()}>
                <p class="eyebrow">{t("Crédits locaux")}</p>
                {local()}
              </Show>
              <Show
                when={props.externalCredits !== undefined}
                fallback={
                  <p class="notice">
                    {t("Mettez à jour Aède pour afficher les crédits enrichis.")}
                  </p>
                }
              >
                <Show when={notice()}>{(message) => <p class="notice">{message()}</p>}</Show>
              </Show>
            </>
          }
        >
          <p class="eyebrow">{t("Crédits enrichis")}</p>
          <CreditList credits={props.externalCredits ?? []} compact={props.compact} />
          <Show when={showLocal()}>
            <details class="credit-local">
              <summary>{t("Vérifier les crédits locaux")}</summary>
              {local()}
            </details>
          </Show>
        </Show>
      </div>
    </Show>
  );
}
