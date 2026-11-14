import { batch, createEffect, createMemo, createSignal, Show } from "solid-js";
import {
  ArtistArtworkReport,
  artworkFamilies,
  missingArtworkTotal,
  type ArtworkCategory,
  type ArtworkPage,
} from "../components/ArtistArtworkReport";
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
  const [kind, setKind] = createSignal<ArtworkCategory>("all");
  const [offset, setOffset] = createSignal(0);
  const [labelsOpened, setLabelsOpened] = createSignal(false);
  createEffect(() => {
    account();
    setOffset(0);
  });
  const capability = createDiagnosticRead(account, async ({ owner, source }) => {
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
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
  return (
    <Show when={account()}>
      <ArtistArtworkReport
        kind={kind()}
        page={page.current()}
        loading={capability.loading() || page.loading()}
        unavailable={capability.current() === false}
        error={capability.error() || page.error()}
        onKind={(next) => {
          if (next === kind()) return;
          batch(() => {
            if (next === "labels") setLabelsOpened(true);
            setOffset(0);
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
