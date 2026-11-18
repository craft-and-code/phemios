import { For, Show } from "solid-js";
import { locale, t } from "../i18n";
import type { AcousticIdentity, Observation } from "../library/catalogue-evidence";
import { creditSourceLink } from "../library/track-detail";
import { CatalogueDisclosure } from "./CatalogueDisclosure";
function receivedAt(seconds: number) {
  return new Date(seconds * 1000).toLocaleString(locale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Chromaprint measures the local file; AcoustID supplies the candidate and its score. */
export function TrackIdentification(props: { identity: AcousticIdentity }) {
  return (
    <CatalogueDisclosure class="catalogue-evidence" heading={t("Identification acoustique")}>
      <Show when={props.identity.fingerprint}>
        {(print) => (
          <>
            <p>Chromaprint · {t("{0} secondes", print().seconds)}</p>
            <textarea
              readonly
              rows={3}
              aria-label={t("Empreinte Chromaprint")}
              value={print().data}
            />
          </>
        )}
      </Show>
      <Show when={props.identity.acoustid}>
        {(answer) => {
          const href = () => creditSourceLink("recording", answer().recording ?? "");
          return (
            <div>
              <p>AcoustID · {receivedAt(answer().fetched_at)}</p>
              <Show when={answer().stale}>
                <p class="notice">{t("Correspondance antérieure à l’empreinte actuelle.")}</p>
              </Show>
              <Show
                when={answer().recording}
                fallback={<p>{t("AcoustID n’a trouvé aucune correspondance.")}</p>}
              >
                <p>
                  {[answer().title, answer().artists.join(", "), answer().album]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <Show when={answer().score !== null}>
                  <p>{t("Score de correspondance · {0} %", answer().score!)}</p>
                </Show>
                <Show when={href()}>
                  {(url) => (
                    <a href={url()} target="_blank" rel="noreferrer">
                      {t("Voir l’enregistrement sur MusicBrainz")}
                    </a>
                  )}
                </Show>
              </Show>
            </div>
          );
        }}
      </Show>
    </CatalogueDisclosure>
  );
}

const factLabels: Record<string, string> = {
  name: "Nom",
  role: "Rôle",
  instruments: "Instruments",
  period: "Période",
  title: "Titre",
  album: "Album",
  artists: "Artistes",
  aliases: "Alias",
  sort_name: "Nom de tri",
  recording: "Enregistrement",
  genres: "Genres",
  area: "Région",
  country_code: "Pays",
  began: "Début",
  ended: "Fin",
  homepage: "Site officiel",
  members: "Membres",
  credits: "Crédits",
  works: "Œuvres",
  discography: "Discographie",
  summary: "Résumé",
  score: "Score",
  first_released: "Première parution",
  kind: "Type",
};
function label(key: string) {
  return t(factLabels[key] ?? key.replaceAll("_", " "));
}
function isPresent(value: unknown) {
  return value !== null && value !== "" && (!Array.isArray(value) || value.length !== 0);
}
function Facts(props: { value: Record<string, unknown> }) {
  return (
    <dl class="file-tags">
      <For each={Object.entries(props.value).filter(([, value]) => isPresent(value))}>
        {([key, value]) => (
          <div>
            <dt>{label(key)}</dt>
            <dd>
              <FactValue value={value} />
            </dd>
          </div>
        )}
      </For>
    </dl>
  );
}
function FactValue(props: { value: unknown }) {
  const value = props.value;
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === "string")) return value.join(" · ");
    return (
      <ol>
        <For each={value}>
          {(item) => (
            <li>
              <FactValue value={item} />
            </li>
          )}
        </For>
      </ol>
    );
  }
  if (value && typeof value === "object") return <Facts value={value as Record<string, unknown>} />;
  if (typeof value === "boolean") return t(value ? "Oui" : "Non");
  return String(value ?? "");
}

export function SourceObservation(props: { claim: Observation }) {
  const title = () =>
    ({
      musicbrainz: "MusicBrainz",
      acoustid: "AcoustID",
      wikipedia: "Wikipedia",
      discogs: "Discogs",
      "aede-artist-display": t("Saisie dans Aède"),
    })[props.claim.source] ?? props.claim.source;
  return (
    <CatalogueDisclosure
      heading={
        <>
          {title()} · {receivedAt(props.claim.fetched_at)}
        </>
      }
    >
      <p>
        {props.claim.confidence === "identified"
          ? t("Identité exacte")
          : t("Score de correspondance · {0} %", props.claim.score!)}
        {" · "}
        {props.claim.review === "accepted"
          ? t("Validée")
          : props.claim.review === "rejected"
            ? t("Rejetée")
            : props.claim.trusted
              ? t("Retenue")
              : t("Non retenue")}
      </p>
      <Show when={props.claim.source_id}>
        <p>
          {t("Identifiant chez la source")} · {props.claim.source_id}
        </p>
      </Show>
      <Show when={props.claim.identity_conflict}>
        <p class="notice">
          {t("Identifiant en conflit avec le catalogue")}
          <Show when={props.claim.local_mbid}>{(id) => <> · {id()}</>}</Show>
        </p>
      </Show>
      <For each={props.claim.differences}>
        {(difference) => (
          <p class="notice">
            {label(difference.field)} · {t("Catalogue")} « {difference.local} » / {t("Source")} «{" "}
            {difference.source} »
          </p>
        )}
      </For>
      <Facts value={props.claim.facts} />
      <Show when={props.claim.details_withheld}>
        <p class="muted">{t("Détails masqués par le contrôle parental.")}</p>
      </Show>
      <Show when={props.claim.facts_truncated}>
        <p>{t("Cette réponse est trop longue pour être affichée en entier.")}</p>
      </Show>
    </CatalogueDisclosure>
  );
}
