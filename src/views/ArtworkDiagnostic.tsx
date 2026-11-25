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
import { artistArtworkRequest } from "../library/artwork-search";
import { hasActiveEnrichment } from "../library/enrichment";
import { logoResultMessage, type LogoOrigin } from "../library/artwork-logo-result";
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
  const [kind, setKind] = createSignal<ArtworkCategory>("all");
  const [offset, setOffset] = createSignal(0);
  const [labelsOpened, setLabelsOpened] = createSignal(false);
  const [logoActive, setLogoActive] = createSignal<string>();
  const [artworkJob, setArtworkJob] = createSignal<number>();
  const [logoStatus, setLogoStatus] = createSignal("");
  const [logoError, setLogoError] = createSignal("");
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(() => {
    account();
    setOffset(0);
    setImportSupported(false);
    setLogoActive(undefined);
    setArtworkJob(undefined);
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
    if (admission.current())
      setImportSupported(status.capabilities?.includes("artist_artwork_import_v1") === true);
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
  function canSearch(row: ArtworkPage["items"][number]) {
    const held = account();
    return (
      held &&
      held.owner.account.role === "admin" &&
      (kind() === "logo"
        ? row.logo_searchable === true && page.current()?.logo_import_supported === true
        : ["portrait", "banner", "background"].includes(kind()))
    );
  }

  createEffect(() => {
    const id = artworkJob();
    if (id === undefined) return;
    const job = library.tasks
      .jobs()
      .find((job) => job.task_id === id && job.source === (account() || undefined)?.source);
    if (job && ["completed", "cancelled", "failed"].includes(job.status)) {
      setArtworkJob(undefined);
      if (job.status === "failed")
        setLogoError(t("La recherche de visuels a échoué. Consultez les tâches."));
      else setLogoStatus(t("Recherche de visuels terminée."));
      void page.refetchAfterWrite();
    }
  });
  async function searchLogo(row: ArtworkPage["items"][number]) {
    const held = account();
    if (!held || !canSearch(row) || logoActive()) return;
    const current = () => alive && account() === held;
    setLogoActive(row.reference);
    setLogoStatus("");
    setLogoError("");
    try {
      const family = kind();
      if (family === "portrait" || family === "banner" || family === "background") {
        const results = await library.tasks.enrich(
          [held.source],
          artistArtworkRequest(row.name, family),
        );
        if (!current()) return;
        const result = results?.[0];
        if (!result) throw Error(t("Une récupération est déjà en cours."));
        if ("error" in result) throw Error(result.error);
        setArtworkJob(result.task);
        setLogoStatus(t("Recherche de visuels démarrée pour {0}.", row.name));
        return;
      }
      const response = await requestAede<LogoOrigin | null>(
        "/api/admin/v1/label-logo",
        {},
        "POST",
        { reference: row.reference },
        held.source,
        held.owner,
      );
      if (!current()) return;
      setLogoStatus(logoResultMessage(response, row.name));
      if (response === null) return;
      await page.refetchAfterWrite();
      if (current()) void library.sync(held.source);
    } catch (error) {
      if (current()) setLogoError(t(errorMessage(error)));
    } finally {
      if (current()) setLogoActive(undefined);
    }
  }
  return (
    <Show when={account()}>
      <ArtistArtworkReport
        kind={kind()}
        page={page.current()}
        loading={capability.loading() || page.loading()}
        unavailable={capability.current() === false}
        error={logoError() || capability.error() || page.error()}
        logoStatus={logoStatus()}
        artworkAction={(row, family) => (
          <div class="doctor-artwork-actions">
            <Show when={canSearch(row)}>
              <ActionButton
                icon="search"
                busy={logoActive() === row.reference}
                disabled={
                  !!logoActive() ||
                  library.tasks.enrichmentPending() ||
                  hasActiveEnrichment(library.tasks.jobs())
                }
                onClick={() => void searchLogo(row)}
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
                disabled={!!logoActive()}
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
