import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import {
  MissingLabelLogosView,
  type MissingLabel,
  type MissingLabelPage,
} from "../components/MissingLabelLogosView";
import { logoResultMessage, type LogoOrigin } from "../library/artwork-logo-result";
import { RefreshButton } from "../components/RefreshButton";
import { t } from "../i18n";
import { createArtworkReview } from "../library/artwork-review";
import { ArtworkCandidatePreview } from "../components/ArtworkCandidatePreview";
import { errorMessage } from "../library/aede-availability";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { referenceSource, type SourceId } from "../library/sources";
import { requestAede } from "../platform/desktop";

const pageSize = 50;

function parsePage(page: MissingLabelPage, offset: number, source: SourceId) {
  if (
    !page ||
    page.offset !== offset ||
    page.limit !== pageSize ||
    !Number.isSafeInteger(page.total) ||
    page.total < 0 ||
    !Number.isSafeInteger(page.max_import_bytes) ||
    page.max_import_bytes < 1 ||
    page.max_import_bytes > 1024 * 1024 ||
    typeof page.import_supported !== "boolean" ||
    !Array.isArray(page.items) ||
    page.items.length !== Math.min(pageSize, Math.max(0, page.total - offset)) ||
    page.items.some(
      (row) =>
        !row ||
        typeof row.name !== "string" ||
        typeof row.reference !== "string" ||
        !row.reference.startsWith("label:") ||
        referenceSource(row.reference) !== source ||
        typeof row.searchable !== "boolean",
    ) ||
    new Set(page.items.map((row) => row.reference)).size !== page.items.length
  )
    throw new Error(t("Liste des labels sans logo invalide."));
  return page;
}

/** Keep catalogue writes attached to the account and source that initiated them. */
export function MissingLabelLogos() {
  const library = useLibrary();
  const scope = createMemo(() => {
    const owner = library.session();
    const source = library.source();
    return owner && !library.demo && library.parental.available(source)
      ? { owner, source, policy: library.parental.viewScope() }
      : false;
  });
  const support = createDiagnosticRead(scope, async ({ owner, source }) => {
    const { capabilities } = await requestAede<{ capabilities: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
    return capabilities?.includes("missing_label_logos_v1")
      ? {
          review: capabilities.includes("artwork_review_v1"),
          discogs: capabilities.includes("label_logo_discogs_page_v1"),
          discogsImage: capabilities.includes("label_logo_discogs_image_v1"),
        }
      : false;
  });
  const [offset, setOffset] = createSignal(0);
  const [active, setActive] = createSignal<string>();
  const [error, setError] = createSignal("");
  const [message, setMessage] = createSignal("");
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(() => {
    scope();
    setOffset(0);
    setActive(undefined);
    setError("");
    setMessage("");
  });
  const results = createDiagnosticRead(
    () => {
      const held = scope();
      return held && support.current() ? { held, offset: offset() } : false;
    },
    async ({ held, offset }) =>
      parsePage(
        await requestAede<MissingLabelPage>(
          "/api/v1/label-logos/missing",
          { offset: String(offset), limit: String(pageSize) },
          "GET",
          null,
          held.source,
          held.owner,
        ),
        offset,
        held.source,
      ),
    { retainOnError: true },
  );
  createEffect(() => {
    const page = results.current();
    if (page && page.offset > 0 && page.offset >= page.total)
      setOffset(Math.floor(Math.max(0, page.total - 1) / page.limit) * page.limit);
  });
  const writable = () => {
    const held = scope();
    return (
      !!held && held.owner.account.role === "admin" && results.current()?.import_supported === true
    );
  };
  const review = createArtworkReview(
    scope,
    (held, body) =>
      requestAede("/api/admin/v1/label-logo", {}, "POST", body, held.source, held.owner),
    async (held) => {
      await results.refetchAfterWrite();
      if (alive && scope() === held) void library.sync(held.source);
    },
  );
  async function update(label: MissingLabel, file: File) {
    const held = scope(),
      page = results.current();
    if (
      !held ||
      !page ||
      !writable() ||
      active() ||
      review.active() ||
      review.candidate() ||
      !page.items.some((row) => row.reference === label.reference)
    )
      return;
    if (!file.size || file.size > page.max_import_bytes) {
      setError(t("Choisissez une image PNG ou JPEG de 1 Mio maximum."));
      return;
    }
    const current = () => alive && scope() === held;
    setActive(label.reference);
    setError("");
    setMessage("");
    try {
      const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
      if (!current()) return;
      const result = await requestAede<LogoOrigin>(
        "/api/admin/v1/label-logo",
        {},
        "POST",
        { reference: label.reference, bytes },
        held.source,
        held.owner,
      );
      if (!current()) return;
      setMessage(logoResultMessage(result, label.name));
      await results.refetchAfterWrite();
      if (current()) void library.sync(held.source);
    } catch (failure) {
      if (current()) setError(t(errorMessage(failure)));
    } finally {
      if (current()) setActive(undefined);
    }
  }
  return (
    <Show when={scope()}>
      <MissingLabelLogosView
        page={results.current()}
        loading={support.pending() || results.pending()}
        refresh={
          <RefreshButton
            label={t("Actualiser les logos de labels")}
            identity={scope()}
            busy={support.loading() || results.loading()}
            pending={support.pending() || results.pending()}
            disabled={!!active()}
            onCancel={() => {
              support.cancel();
              results.cancel();
            }}
            onRefresh={() => (support.current() ? results.refetch() : support.refetch())}
          />
        }
        unavailable={support.current() === false}
        writable={writable()}
        active={active() || review.active() || (review.candidate() ? "review" : undefined)}
        searchSupported={support.current() ? !!(support.current() || undefined)?.review : false}
        error={error() || review.error() || results.error() || support.error()}
        message={message() || review.message()}
        discogs={review.discogs()}
        candidate={(row) => (
          <Show when={review.candidate()?.reference === row.reference && review.candidate()}>
            {(candidate) => (
              <ArtworkCandidatePreview
                candidate={candidate()}
                busy={!!active() || !!review.active()}
                onReview={(accept) => void review.review(accept)}
              />
            )}
          </Show>
        )}
        onPage={setOffset}
        onSearch={(label) => {
          if (
            writable() &&
            support.current() &&
            (support.current() || undefined)?.review &&
            !active()
          ) {
            setError("");
            setMessage("");
            void review.search(label, "logo");
          }
        }}
        onImport={(label, file) => void update(label, file)}
      />
    </Show>
  );
}
