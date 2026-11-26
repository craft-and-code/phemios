import { FileImportButton } from "../components/FileImportButton";
import { batch, createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import {
  ArtistArtworkReport,
  artworkSearchLabel,
  artworkFamilies,
  missingArtworkTotal,
  type ArtworkCategory,
  type ArtworkPage,
} from "../components/ArtistArtworkReport";
import { createArtworkReview } from "../library/artwork-review";
import { ArtworkCandidatePreview } from "../components/ArtworkCandidatePreview";
import { ActionButton } from "../components/ActionButton";
import { errorMessage } from "../library/aede-availability";
import { RefreshButton } from "../components/RefreshButton";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { MissingLabelLogos } from "./MissingLabelLogos";

const size = 50;
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** Review Aède's local artwork inventory without querying external providers. */
export function ArtworkDiagnostic() {
  const library = useLibrary();
  const account = createMemo(() => {
    const owner = library.session();
    const source = library.source();
    return owner && !library.demo && library.parental.available(source)
      ? { owner, source, policy: library.parental.viewScope() }
      : false;
  });
  const [importSupported, setImportSupported] = createSignal(false);
  const [reviewSupported, setReviewSupported] = createSignal(false);
  const [kind, setKind] = createSignal<ArtworkCategory>("all");
  const [offset, setOffset] = createSignal(0);
  const [labelsOpened, setLabelsOpened] = createSignal(false);
  const [logoActive, setLogoActive] = createSignal<string>();
  const [logoStatus, setLogoStatus] = createSignal("");
  const [logoError, setLogoError] = createSignal("");
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(() => {
    account();
    setOffset(0);
    setImportSupported(false);
    setLogoActive(undefined);
    setLogoStatus("");
    setLogoError("");
  });
  const capability = createDiagnosticRead(account, async ({ owner, source }, admission) => {
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
    if (admission.current()) {
      setImportSupported(status.capabilities?.includes("artist_artwork_import_v1") === true);
      setReviewSupported(status.capabilities?.includes("artwork_review_v1") === true);
    }
    return status.capabilities?.includes("missing_artist_artwork_v2") === true;
  });
  const page = createDiagnosticRead(
    () => {
      const held = account();
      const selected = kind();
      return held && selected !== "labels" && capability.current()
        ? { ...held, kind: selected, offset: offset() }
        : false;
    },
    async (held) => {
      const result = await requestAede<ArtworkPage>(
        "/api/v1/artwork/missing",
        { kind: held.kind, offset: String(held.offset), limit: String(size) },
        "GET",
        null,
        held.source,
        held.owner,
      );
      if (
        !result ||
        result.kind !== held.kind ||
        result.offset !== held.offset ||
        result.limit !== size ||
        !count(result.artist_count) ||
        !count(result.missing_artists) ||
        result.missing_artists > result.artist_count ||
        !result.missing ||
        artworkFamilies.some(
          ([key]) => !count(result.missing[key]) || result.missing[key] > result.missing_artists,
        ) ||
        !Array.isArray(result.items) ||
        result.items.length !==
          Math.min(size, Math.max(0, missingArtworkTotal(result) - held.offset)) ||
        result.items.some(
          (row) =>
            !row ||
            typeof row.name !== "string" ||
            typeof row.reference !== "string" ||
            !row.reference.startsWith("artist:") ||
            referenceSource(row.reference) !== held.source ||
            (row.musicbrainz_id != null &&
              (typeof row.musicbrainz_id !== "string" ||
                !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.musicbrainz_id))) ||
            !Array.isArray(row.missing) ||
            row.missing.length === 0 ||
            new Set(row.missing).size !== row.missing.length ||
            row.missing.some((value) => !artworkFamilies.some(([key]) => key === value)) ||
            (held.kind !== "all" && !row.missing.includes(held.kind)),
        ) ||
        new Set(result.items.map((row) => row.reference)).size !== result.items.length
      )
        throw Error(t("Réponse Aède invalide."));
      return result;
    },
    { retainOnError: true },
  );
  createEffect(() => {
    const ready = page.current();
    if (ready && ready.offset && ready.offset >= missingArtworkTotal(ready))
      setOffset(Math.floor(Math.max(0, missingArtworkTotal(ready) - 1) / size) * size);
  });
  async function importImage(
    row: ArtworkPage["items"][number],
    family: import("../components/ArtistArtworkReport").ArtworkFamily,
    file: File,
  ) {
    const held = account();
    if (!held || held.owner.account.role !== "admin" || !importSupported() || logoActive()) return;
    if (!file.size || file.size > 8 * 1024 * 1024) {
      setLogoError(t("Choisissez une image PNG ou JPEG de 8 Mio maximum."));
      return;
    }
    const current = () => alive && account() === held;
    setLogoActive(row.reference);
    setLogoError("");
    setLogoStatus("");
    try {
      const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
      if (!current()) return;
      await requestAede(
        "/api/admin/v1/artist-artwork",
        {},
        "POST",
        { reference: row.reference, kind: family, bytes },
        held.source,
        held.owner,
      );
      if (!current()) return;
      void library.sync(held.source);
      setLogoStatus(t("Image importée."));
      await page.refetchAfterWrite();
    } catch (failure) {
      if (current()) setLogoError(errorMessage(failure));
    } finally {
      if (current()) setLogoActive(undefined);
    }
  }
  const reviewScope = createMemo(() => {
    const held = account(),
      family = kind();
    return held && family !== "all" && family !== "labels" ? { ...held, family } : false;
  });
  const review = createArtworkReview(
    reviewScope,
    (held, body) =>
      requestAede("/api/admin/v1/label-logo", {}, "POST", body, held.source, held.owner),
    async (held) => {
      await page.refetchAfterWrite();
      if (alive && (account() || undefined)?.owner === held.owner) void library.sync(held.source);
    },
  );
  const active = () => logoActive() || review.active();
  const canSearch = (row: ArtworkPage["items"][number]) => {
    const held = account();
    return (
      !!held &&
      held.owner.account.role === "admin" &&
      reviewSupported() &&
      (kind() !== "logo" || row.logo_searchable === true)
    );
  };
  return (
    <Show when={account()}>
      <ArtistArtworkReport
        kind={kind()}
        page={page.current()}
        loading={capability.loading() || page.loading()}
        unavailable={capability.current() === false}
        error={logoError() || review.error() || capability.error() || page.error()}
        logoStatus={
          logoStatus() ||
          review.message() ||
          (capability.current() && !reviewSupported()
            ? t(
                "Mettez à jour puis redémarrez Aède pour prévisualiser les visuels avant de les enregistrer.",
              )
            : "")
        }
        artworkPreview={(row) => (
          <Show when={review.candidate()?.reference === row.reference && review.candidate()}>
            {(candidate) => (
              <ArtworkCandidatePreview
                candidate={candidate()}
                busy={!!active()}
                onReview={(accept) => void review.review(accept)}
              />
            )}
          </Show>
        )}
        artworkAction={(row, family) => (
          <div class="doctor-artwork-actions">
            <Show when={canSearch(row)}>
              <ActionButton
                icon="search"
                busy={review.active() === row.reference}
                disabled={!!active() || !!review.candidate()}
                onClick={() => {
                  setLogoStatus("");
                  setLogoError("");
                  void review.search(
                    row,
                    kind() as import("../library/artwork-review").ArtworkFamily,
                  );
                }}
              >
                {t(artworkSearchLabel(family))}
              </ActionButton>
            </Show>
            <Show
              when={
                account() &&
                (account() || undefined)?.owner.account.role === "admin" &&
                importSupported()
              }
            >
              <FileImportButton
                name={row.name}
                disabled={!!active() || !!review.candidate()}
                onFile={(file) => void importImage(row, family, file)}
              />
            </Show>
          </div>
        )}
        onKind={(next) => {
          if (next === kind()) return;
          batch(() => {
            if (next === "labels") setLabelsOpened(true);
            setOffset(0);
            setLogoStatus("");
            setLogoError("");
            setKind(next);
          });
        }}
        onPage={setOffset}
        labels={
          <Show when={labelsOpened()}>
            <MissingLabelLogos />
          </Show>
        }
        refresh={
          <RefreshButton
            label={t("Actualiser les visuels")}
            identity={account()}
            busy={capability.loading() || page.loading()}
            pending={capability.pending() || page.pending()}
            onCancel={() => {
              capability.cancel();
              page.cancel();
            }}
            onRefresh={() => (capability.current() ? page.refetch() : capability.refetch())}
          />
        }
      />
    </Show>
  );
}
