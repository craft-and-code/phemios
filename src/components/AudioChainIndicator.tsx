import { onCleanup } from "solid-js";
import { useLibrary } from "../library/context";
import { AudioChainStatusView } from "./AudioChainStatus";
/** Mount only in an open disclosure; all consumers share one read-only observer. */
export function AudioChainIndicator() {
  const observer = useLibrary().audioChain;
  onCleanup(observer.watch());
  return <AudioChainStatusView observation={observer.observation()} compact />;
}
