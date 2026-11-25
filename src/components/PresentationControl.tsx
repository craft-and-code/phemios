import { useLibrary } from "../library/context";
import type { PresentationKind } from "../presentation/controller";
import { copyText } from "../platform/clipboard";
import { PresentationControlView } from "./PresentationControlView";
/** Both receiver buttons retain the same native share across dialog reopen and menu navigation. */
export function PresentationControl(props: {
  mode: PresentationKind;
  onPresent?: (() => void) | undefined;
  withLabel?: boolean;
}) {
  return (
    <PresentationControlView
      mode={props.mode}
      share={useLibrary().presentation}
      withLabel={props.withLabel}
      onCopy={(text) => copyText(Promise.resolve(text))}
      onPresent={() => {}}
    />
  );
}
