import { CreditEditor } from "./CreditEditor";
import { createMemo, createSignal, Show } from "solid-js";
import { t } from "../i18n";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useLibrary } from "../library/context";
import { parseMusicEntity, type MusicEntityKind, type GroupKind } from "../library/music-entity";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { MusicEntityView } from "../components/MusicEntityView";
import { Feedback } from "../components/Feedback";
import { PageLoader } from "../components/PageLoader";
import { ContributorPortrait } from "./ContributorPortrait";
import { parseTrackDetail } from "../library/track-detail";
import { CreditEnrichment } from "../components/CreditEnrichment";
import { MusicBrainzContribution } from "../components/MusicBrainzContribution";

/** Read from the engine that owns the reference and keep stale replies out of navigation. */
export function MusicEntityPage(props: {
  kind: MusicEntityKind;
  reference: string;
  trackReference?: string | undefined;
}) {
  const library = useLibrary();
  const owner = () => library.sessionFor(props.reference);
  const visible = () => library.parental.available(referenceSource(props.reference));
  const scope = createMemo(() => {
    const session = owner();
    const visibility = library.parental.viewScope();
    return session && visible()
      ? { ref: props.reference, session, kind: props.kind, visibility }
      : undefined;
  });
  const [page, setPage] = createSignal<{
    scope: NonNullable<ReturnType<typeof scope>>;
    offset: number;
  }>();
  const read = createDiagnosticRead(
    () => {
      const current = scope();
      if (!current) return false;
      const held = page();
      const offset =
        current.kind === "participations" ? (held?.scope === current ? held.offset : 0) : undefined;
      return { scope: current, offset };
    },
    async ({ scope: current, offset }, admission) => {
      const { ref, session } = current;
      const source = referenceSource(ref);
      if (offset !== undefined) {
        const status = await requestAede<{ capabilities?: string[] }>(
          "/api/v1/status",
          {},
          "GET",
          null,
          source,
          session,
        );
        if (!admission.current()) throw new Error(t("Chargement annulé."));
        if (!status.capabilities?.includes("member_participations"))
          throw new Error(
            t("Mettez à jour puis redémarrez Aède pour afficher les titres concernés."),
          );
      }
      const raw = await requestAede(
        "/api/v1/music",
        { ref, ...(offset === undefined ? {} : { offset: String(offset) }) },
        "GET",
        null,
        source,
        session,
      );
      if (!admission.current()) return undefined;
      const entity = parseMusicEntity(raw, ref, offset);
      // Grouping can remove the last page after a scan or a credit update.
      if (
        entity.participations &&
        entity.participations.offset > 0 &&
        entity.participations.offset >= entity.participations.total
      ) {
        setPage({ scope: current, offset: 0 });
        return undefined;
      }
      return entity;
    },
  );
  const credits = createDiagnosticRead(
    () => {
      const current = scope();
      const entity = read.current();
      if (current?.kind !== "recording" || !entity) return false;
      const track =
        props.trackReference ??
        entity.groups.find((group) => group.kind === "tracks")?.items[0]?.reference;
      return track && referenceSource(track) === referenceSource(current.ref)
        ? { current, track }
        : false;
    },
    async ({ current, track }) => {
      const detail = parseTrackDetail(
        await requestAede(
          "/api/v1/track",
          { ref: track },
          "GET",
          null,
          referenceSource(track),
          current.session,
        ),
        track,
      );
      if (detail.recording !== current.ref)
        throw new Error(t("Cette piste n’appartient plus à cet enregistrement."));
      return detail;
    },
  );
  const recordingAlbum = createMemo(() => {
    const release = credits.current()?.release;
    return release && referenceSource(release) === referenceSource(props.reference)
      ? library.albums().find((album) => album.reference === release)
      : undefined;
  });
  return (
    <>
      <Show when={!owner()}>
        <p class="notice">{t("Connectez Aède pour consulter cette fiche.")}</p>
      </Show>
      <Show when={read.loading()}>
        <PageLoader result />
      </Show>
      <Feedback
        error
        persistent
        message={
          owner() && !visible()
            ? t("Le contrôle parental ne peut pas être vérifié. Reconnectez Aède.")
            : read.error()
        }
      />
      <Show when={read.current()}>
        {(entity) => (
          <MusicEntityView
            kind={props.kind}
            entity={entity()}
            readGroup={async (kind: GroupKind, offset: number, revision?: string) => {
              const held = scope();
              if (!held) throw new Error(t("Session invalide."));
              const raw = await requestAede(
                "/api/v1/music",
                {
                  ref: held.ref,
                  group: kind,
                  offset: String(offset),
                  ...(revision ? { revision } : {}),
                },
                "GET",
                null,
                referenceSource(held.ref),
                held.session,
              );
              if (scope() !== held) throw new Error(t("Chargement annulé."));
              const reply = parseMusicEntity(raw, held.ref);
              const page = reply.groups.find((row) => row.kind === kind);
              if (
                !page ||
                page.offset !== offset ||
                !page.revision ||
                (revision && page.revision !== revision)
              )
                throw new Error(t("Page musicale Aède invalide."));
              return page;
            }}
            recordingAlbum={recordingAlbum()}
            recordingCredits={credits.current()}
            recordingCreditsLoading={credits.loading()}
            recordingCreditError={credits.error()}
            creditAction={
              <Show when={credits.current()?.reference} keyed>
                {(reference) => (
                  <CreditEnrichment
                    reference={reference}
                    disabled={credits.current()?.credit_status === "unidentified"}
                    onSettled={() => void credits.refetch()}
                  />
                )}
              </Show>
            }
            corrections={
              <>
                <Show when={props.kind === "recording"}>
                  <MusicBrainzContribution
                    kind="recording"
                    title={entity().title}
                    mbid={credits.current()?.credit_status === "untrusted" ? null : entity().mbid}
                    credits={[
                      ...(credits.current()?.credits ?? []),
                      ...(
                        credits.current()?.external_credits ??
                        entity().external_credits ??
                        []
                      ).filter((credit) => !credit.work),
                    ]}
                  />
                </Show>
                <Show when={["recording", "work"].includes(props.kind)}>
                  <CreditEditor
                    reference={props.reference}
                    onSaved={() => {
                      void read.refetchAfterWrite();
                      void credits.refetchAfterWrite();
                    }}
                  />
                </Show>
              </>
            }
            portrait={
              <Show when={entity().portrait}>
                {(portrait) => (
                  <ContributorPortrait
                    reference={entity().reference}
                    name={entity().title}
                    portrait={portrait()}
                  />
                )}
              </Show>
            }
            onOffset={(offset) => {
              const current = scope();
              if (current) setPage({ scope: current, offset });
            }}
          />
        )}
      </Show>
    </>
  );
}
