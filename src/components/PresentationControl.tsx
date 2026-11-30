import { useLibrary } from "../library/context";
import type { PresentationKind } from "../presentation/controller";
import { PresentationControlView } from "./PresentationControlView";
/** Both receiver buttons retain the same native share across dialog reopen and menu navigation. */
export function PresentationControl(props: {
  mode: PresentationKind;
  directAirplay?: boolean | undefined;
  onPresent?: (() => void) | undefined;
  withLabel?: boolean;
}) {
  return (
    <PresentationControlView
      mode={props.mode}
      directAirplay={props.directAirplay}
      share={useLibrary().presentation}
      withLabel={props.withLabel}
      onPresent={() => {}}
    />
  );
}
