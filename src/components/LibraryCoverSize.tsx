import type { CoverSection, createCoverSizing } from "../library/cover-sizing";
import { CoverSize } from "./CoverSize";

/** Every cover-size control uses the same scoped preview, commit and reset. */
export function LibraryCoverSize(props: {
  preferences: ReturnType<typeof createCoverSizing>;
  section?: CoverSection;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <CoverSize
      value={props.preferences.coverSize(props.section)}
      resetValue={props.preferences.coverSizeDefault(props.section)}
      disabled={props.disabled ?? false}
      label={props.label}
      onPreview={(value) => props.preferences.previewCoverSize(props.section, value)}
      onChange={(value) => props.preferences.setCoverSize(props.section, value)}
    />
  );
}
