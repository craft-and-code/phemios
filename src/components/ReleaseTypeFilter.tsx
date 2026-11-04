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
  albums: readonly Album[];
  value: ReleaseCategory | undefined;
  onChange: (value: ReleaseCategory | undefined) => void;
}) {
  const count = (category: ReleaseCategory) =>
    props.albums.filter((album) => (album.releaseCategory ?? "unknown") === category).length;
  return (
    <ChoiceChips
      label={t("Types de publication")}
      choices={releaseCategories
        .filter((category) => ["album", "ep", "single"].includes(category) || count(category) > 0)
        .map((category) => ({
          id: category,
          label: `${releaseCategoryLabel(category)} (${count(category)})`,
        }))}
      selected={props.value ? [props.value] : []}
      onSelect={(value) =>
        props.onChange(value && value !== props.value ? (value as ReleaseCategory) : undefined)
      }
    />
  );
}
