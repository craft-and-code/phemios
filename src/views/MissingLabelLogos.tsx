import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import {
  MissingLabelLogosView,
  type MissingLabel,
  type MissingLabelPage,
} from "../components/MissingLabelLogosView";
import { logoResultMessage, type LogoOrigin } from "../library/artwork-logo-result";
import { RefreshButton } from "../components/RefreshButton";
import { t } from "../i18n";
import { discogsLabelLogo, rememberDiscogsLabelLogo } from "../library/discogs-label-logo";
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
          discogs: capabilities.includes("label_logo_discogs_page_v1"),
          discogsImage: capabilities.includes("label_logo_discogs_image_v1"),
        }
      : false;
  });
  const [offset, setOffset] = createSignal(0);
  const [active, setActive] = createSignal<string>();
  const [error, setError] = createSignal("");
  const [message, setMessage] = createSignal("");
  const [discogs, setDiscogs] = createSignal<{ reference: string; url: string }>();
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(() => {
    scope();
    setOffset(0);
    setDiscogs(undefined);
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
  async function update(label: MissingLabel, file?: File) {
    const held = scope(),
      page = results.current();
    if (
      !held ||
      !page ||
      !writable() ||
      active() ||
      referenceSource(label.reference) !== held.source ||
      !page.items.some((row) => row.reference === label.reference) ||
      (!file && !label.searchable)
    )
      return;
    if (file && (!file.size || file.size > page.max_import_bytes)) {
      setError(t("Choisissez une image PNG ou JPEG de 1 Mio maximum."));
      return;
    }
    const current = () => alive && scope() === held;
    setActive(label.reference);
    if (discogs()?.reference === label.reference) setDiscogs(undefined);
    setError("");
    setMessage("");
    try {
      const bytes = file ? Array.from(new Uint8Array(await file.arrayBuffer())) : undefined;
      if (!current()) return;
      const capabilities = support.current();
      const result = await requestAede<
        LogoOrigin | { discogs_url: string; preview?: unknown; discogs_status?: string } | null
      >(
        "/api/admin/v1/label-logo",
        {},
        "POST",
        {
          reference: label.reference,
          ...(bytes
            ? { bytes }
            : capabilities && capabilities.discogs
              ? {
                  discogs_fallback: true,
                  ...(capabilities.discogsImage && { discogs_image: true }),
                }
              : {}),
        },
        held.source,
        held.owner,
      );
      if (!current()) return;
      if (result && "discogs_url" in result) {
        if (
          typeof result.discogs_url !== "string" ||
          !/^https:\/\/www\.discogs\.com\/label\/[1-9]\d*$/.test(result.discogs_url)
        )
          throw Error(t("Réponse d’Aède invalide pour ce logo."));
        setDiscogs({ reference: label.reference, url: result.discogs_url });
        if (result.preview !== undefined) {
          rememberDiscogsLabelLogo(label.reference, held.owner, result.discogs_url, result.preview);
          setMessage(t("Logo Discogs affiché temporairement pour {0}.", label.name));
        } else if (result.discogs_status === "token_required") {
          setMessage(t("Configurez le jeton Discogs dans Aède pour afficher le logo."));
        } else if (result.discogs_status === "unavailable") {
          setMessage(t("Discogs n’a pas pu fournir le logo. Vérifiez le jeton ou réessayez."));
        } else {
          setMessage(logoResultMessage(null, label.name));
        }
        return;
      }
      setMessage(logoResultMessage(result, label.name));
      if (result === null) return;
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
        active={active()}
        error={error() || results.error() || support.error()}
        message={message()}
        discogs={discogs()}
        preview={(label) => {
          const held = scope();
          return held ? discogsLabelLogo(label.reference, held.owner) : undefined;
        }}
        onPage={setOffset}
        onSearch={(label) => void update(label)}
        onImport={(label, file) => void update(label, file)}
      />
    </Show>
  );
}
