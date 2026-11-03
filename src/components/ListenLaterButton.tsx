import { useLibrary } from "../library/context";
import { ListenLaterButtonView } from "./ListenLaterButtonView";
/** Connected adapter delegates selection, artist expansion and all progress to the shared library/core. */
export function ListenLaterButton(props: {
  reference: string;
  title: string;
  placement?: "cover" | "header";
}) {
  const library = useLibrary();
  const queue = () => library.listenLater;
  return (
    <ListenLaterButtonView
      title={props.title}
      placement={props.placement}
      selected={queue()?.state(props.reference) ?? false}
      disabled={!queue() || !queue()!.canEdit(props.reference) || queue()!.busy(props.reference)}
      hint={queue()?.hint(props.reference)}
      onToggle={async () => {
        await queue()?.toggle(props.reference);
      }}
    />
  );
}
