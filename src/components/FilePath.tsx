import { createLocalFileReveal } from "../library/local-file-reveal";
import { Feedback } from "./Feedback";
import { FilePathView } from "./FilePathView";

/** Keep report paths selectable and reveal current local catalogue files. */
export function FilePath(props: { path: string; reference: string | null | undefined }) {
  const action = createLocalFileReveal(() => props.reference);
  return (
    <>
      <FilePathView
        path={props.path}
        busy={action.busy()}
        onReveal={action.available() ? action.reveal : undefined}
      />
      <Feedback error message={action.error()} onClose={action.dismissError} />
    </>
  );
}
