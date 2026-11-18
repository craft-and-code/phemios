import { useLibrary } from "../library/context";
import { NetworkAudioSettings } from "./NetworkAudioSettings";

/** Both entry points control the same Aède session, including its receiver heartbeat. */
export function NetworkAudio(props: { castOnly?: boolean } = {}) {
  const library = useLibrary();
  return (
    <NetworkAudioSettings
      castOnly={props.castOnly}
      audio={library.networkAudio}
      source={library.source()}
      session={library.session()}
      queueSize={library.player.queue().length}
    />
  );
}
