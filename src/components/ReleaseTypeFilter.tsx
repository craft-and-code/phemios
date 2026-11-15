import { createMemo } from "solid-js";
import { ChoiceChips } from "./ChoiceChips";
import { t } from "../i18n";
import {
  releaseCategories,
  releaseCategoryLabel,
  type ReleaseCategory,
} from "../library/release-types";
import type { Album } from "../library/types";
/** Only the caller’s owned editions contribute counts; no discography lookup or download. */
export function ReleaseTypeFilter(props: {
  albums?: readonly Album[];
  totals?: Partial<Record<ReleaseCategory, number>> | undefined;
  value: ReleaseCategory | undefined;
  onChange: (value: ReleaseCategory | undefined) => void;
}) {
  const counts = createMemo(() => {
    if (props.totals) return props.totals;
    const totals: Partial<Record<ReleaseCategory, number>> = {};
    for (const album of props.albums ?? []) {
      const category = album.releaseCategory ?? "unknown";
      totals[category] = (totals[category] ?? 0) + 1;
    }
    return totals;
  });
  const choices = createMemo(() =>
    releaseCategories.flatMap((category) => {
      const count = counts()[category];
      return count ? [{ id: category, label: `${releaseCategoryLabel(category)} (${count})` }] : [];
    }),
  );
  return (
    <ChoiceChips
      label={t("Types de publication")}
      choices={choices()}
      selected={props.value ? [props.value] : []}
      onSelect={(value) =>
        props.onChange(value && value !== props.value ? (value as ReleaseCategory) : undefined)
      }
    />
  );
}
