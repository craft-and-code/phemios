import { For, Show } from "solid-js";
import { t } from "../i18n";
import type {
  ArtistRelations,
  Membership,
  MusicLink,
  TrackVersions,
} from "../library/catalogue-relations";
import { creditSourceLink, trackCreditDescription, trackCreditLink } from "../library/track-detail";
import { musicEntityLink } from "../library/music-entity";
import { CatalogueDisclosure, CatalogueDisclosureGroup } from "./CatalogueDisclosure";

function previewCount(shown: number, total: number) {
  return t("{0} sur {1} affichés", shown, total);
}
function LinkList(props: {
  label: string;
  page: { items: MusicLink[]; total: number };
  album?: boolean;
}) {
  return (
    <Show when={props.page.items.length}>
      <CatalogueDisclosure
        heading={
          <>
            {props.label} <small>({props.page.total})</small>
          </>
        }
      >
        <ul>
          <For each={props.page.items}>
            {(row) => (
              <li>
                <a
                  href={`#/${props.album ? "album" : "track"}/${encodeURIComponent(row.reference)}`}
                >
                  {row.title}
                </a>
                <Show when={row.album_title && row.release}>
                  {(release) => (
                    <a class="muted" href={`#/album/${encodeURIComponent(release())}`}>
                      {row.album_title}
                    </a>
                  )}
                </Show>
                <Show when={row.roles?.length || row.qualifiers?.length}>
                  <small>
                    {[
                      ...(row.roles ?? []).map((role) => trackCreditDescription({ role })),
                      ...(row.qualifiers ?? []).map(
                        (role) => ({ live: t("En concert"), cover: t("Reprise") })[role] ?? role,
                      ),
                    ].join(" · ")}
                  </small>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={props.page.total > props.page.items.length}>
          <small>{previewCount(props.page.items.length, props.page.total)}</small>
        </Show>
      </CatalogueDisclosure>
    </Show>
  );
}

function membershipDates(row: Membership): string {
  if (row.began && row.ended) return `${row.began} – ${row.ended}`;
  if (row.began)
    return row.over === false ? t("Depuis {0}", row.began) : t("Début : {0}", row.began);
  if (row.ended) return t("Fin : {0}", row.ended);
  return "";
}

function MembershipList(props: { title: string; rows: Membership[] }) {
  return (
    <Show when={props.rows.length}>
      <CatalogueDisclosure heading={props.title}>
        <ul>
          <For each={props.rows}>
            {(row) => {
              const name = row.credited_as || row.name;
              const reference = row.reference ?? row.contributor?.reference;
              const target =
                row.side === "member" && reference
                  ? musicEntityLink(reference, "participations")
                  : (trackCreditLink(row) ??
                    (row.contributor && musicEntityLink(row.contributor.reference, "contributor")));
              const source = row.source === "musicbrainz" ? "MusicBrainz" : row.source;
              const url =
                row.source === "musicbrainz"
                  ? creditSourceLink("artist", row.artist_mbid)
                  : undefined;
              return (
                <li>
                  <Show when={target} fallback={<strong>{name}</strong>}>
                    {(link) => <a href={link()}>{name}</a>}
                  </Show>
                  <small>
                    {[
                      row.role === "member of band" ? t("Membre du groupe") : row.role,
                      ...row.attributes.map((role) => trackCreditDescription({ role })),
                      membershipDates(row),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <small>
                    {t("Source :")}{" "}
                    <Show when={url} fallback={source}>
                      {(link) => (
                        <a href={link()} target="_blank" rel="noreferrer">
                          {source}
                        </a>
                      )}
                    </Show>
                  </small>
                </li>
              );
            }}
          </For>
        </ul>
      </CatalogueDisclosure>
    </Show>
  );
}

/** Display existing Aède relations in their independent disclosure group. */
export function ArtistRelationsView(props: { relations: ArtistRelations; editions?: boolean }) {
  return (
    <CatalogueDisclosureGroup>
      <ArtistRelationDisclosures {...props} />
    </CatalogueDisclosureGroup>
  );
}

/** Relation disclosures can share the metadata footer's existing group and spacing. */
export function ArtistRelationDisclosures(props: {
  relations: ArtistRelations;
  editions?: boolean;
}) {
  return (
    <>
      <Show when={props.relations.memberships}>
        {(page) => (
          <>
            <MembershipList
              title={t("Membres")}
              rows={page().items.filter((row) => row.side === "member")}
            />
            <MembershipList
              title={t("Groupes et collaborations")}
              rows={page().items.filter((row) => row.side === "group")}
            />
            <Show when={page().total > page().items.length}>
              <small>{previewCount(page().items.length, page().total)}</small>
            </Show>
          </>
        )}
      </Show>
      <Show when={props.relations.credit_contributions}>
        {(rows) => (
          <>
            <LinkList label={t("Contributions aux pistes")} page={rows().tracks} />
            <Show when={props.editions !== false}>
              <ArtistEditionContributions page={rows().editions} />
            </Show>
          </>
        )}
      </Show>
    </>
  );
}

/** Edition roles remain accessible independently of the artist's publication grids. */
export function ArtistEditionContributions(props: {
  page: NonNullable<ArtistRelations["credit_contributions"]>["editions"] | undefined;
}) {
  return (
    <Show when={props.page}>
      {(page) => <LinkList label={t("Contributions aux éditions")} page={page()} album />}
    </Show>
  );
}

/** Separate another placement of the recording from another interpretation of the work. */
export function TrackVersionsView(props: { versions: TrackVersions }) {
  return (
    <>
      <LinkList label={t("Même enregistrement")} page={props.versions.same_recording} />
      <LinkList label={t("Autres enregistrements de l’œuvre")} page={props.versions.same_work} />
    </>
  );
}
