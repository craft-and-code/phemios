import { createMemo, createSignal, Show } from "solid-js";
import { t } from "../i18n";
import { createCatalogDetail } from "../library/catalog-detail";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { readEac, type EacReport } from "../library/eac";
import { readEditionComparison, type EditionPair } from "../library/edition-comparison";
import { editionChoices, type PreferredEdition } from "../library/preferred-edition";
import type { AccountSession } from "../library/server";
import { Artwork } from "./Artwork";
import { EditionComparisonDialog } from "./EditionComparisonDialog";
import { Icon } from "./Icon";

function ripStatus(report: EacReport | undefined) {
  if (!report?.logs.length) return t("Aucun résultat EAC disponible");
  if (report.logs.every((log) => log.error))
    return t("Journal EAC illisible ou format non pris en charge.");
  if (!report.checked_at) return t("Journal disponible · fichiers non vérifiés");
  if (!report.current) return t("Résultats périmés");
  const coverage = report.logs.flatMap((log) => log.coverage ?? []);
  if (
    coverage.some((entry) => entry.status === "different") ||
    report.logs.some((log) => log.checks.some((check) => check.audio_crc === "mismatch"))
  )
    return t("Différence détectée");
  if (
    report.logs.every(
      (log) =>
        !log.error &&
        !!log.log.sessions.length &&
        log.coverage?.length === log.log.sessions.length &&
        log.coverage.every((entry) => entry.status === "matched"),
    )
  )
    return t("CRC concordants sur les disques vérifiés");
  return t("Contrôle EAC incomplet");
}

export function AlbumEditionComparison(props: {
  choice: PreferredEdition;
  owner: AccountSession;
  disabled: boolean;
  error: string;
  onPrefer: (reference: string) => void;
  onClose: () => void;
}) {
  const library = useLibrary();
  const [selection, setSelection] = createSignal<EditionPair<string>>([
    props.choice.reference,
    (props.choice.preferred !== props.choice.reference && props.choice.preferred) ||
      props.choice.items.find((row) => row.reference !== props.choice.reference)!.reference,
  ]);
  const selected = createMemo(() => {
    const [left, right] = selection();
    const first =
      props.choice.items.find((item) => item.reference === left) ?? props.choice.items[0]!;
    const second =
      props.choice.items.find((item) => item.reference === right && item !== first) ??
      props.choice.items.find((item) => item !== first)!;
    return [first, second] as const;
  });
  const left = createMemo(() => selected()[0].reference);
  const right = createMemo(() => selected()[1].reference);
  const read = createDiagnosticRead(
    () => ({ references: [left(), right()] as const, owner: props.owner }),
    ({ references, owner }) => readEditionComparison(references, owner),
  );
  const rip = [left, right].map((reference) =>
    createCatalogDetail(
      () => !!read.current() && reference(),
      () => props.owner,
      (value, owner, admission) => readEac(value, owner, admission.current),
    ),
  );
  return (
    <EditionComparisonDialog
      selected={selected()}
      options={editionChoices(props.choice).slice(1)}
      preferred={props.choice.preferred}
      disabled={props.disabled}
      error={read.error() || props.error}
      loading={read.pending()}
      result={read.current()}
      eac={(side) => {
        const result = rip[side]!;
        return result.pending()
          ? t("Chargement…")
          : result.error()
            ? t("État EAC indisponible")
            : ripStatus(result.current());
      }}
      artwork={(reference) => (
        <Show
          when={library.albums().find((album) => album.reference === reference)}
          fallback={
            <span class="edition-cover-fallback">
              <Icon name="disc" />
            </span>
          }
          keyed
        >
          {(album) => <Artwork album={album} thumbnail priority />}
        </Show>
      )}
      onSelect={(side, reference) =>
        setSelection(side === 0 ? [reference, right()] : [left(), reference])
      }
      onPrefer={props.onPrefer}
      onRetry={() => void read.refetch()}
      onClose={props.onClose}
    />
  );
}
