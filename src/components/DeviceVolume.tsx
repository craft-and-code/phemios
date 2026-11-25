import { t } from "../i18n";
import { createMemo, createSignal, onMount } from "solid-js";
import { useLibrary } from "../library/context";
import { getRuntimeInfo, playbackDeviceVolume } from "../platform/desktop";
import { createDeviceVolume } from "../library/device-volume";
import { DeviceVolumeView } from "./DeviceVolumeView";
export function DeviceVolume() {
  const library = useLibrary(),
    player = library.player;
  const [supported, setSupported] = createSignal(false);
  const [failure, setFailure] = createSignal("");
  onMount(() => {
    void getRuntimeInfo()
      .then((v) => {
        const available = v.native && v.capabilities?.includes("native_device_volume_v1") === true;
        setSupported(available);
        if (!available)
          setFailure(t("Mettez à jour Phémios pour piloter le volume du périphérique."));
      })
      .catch((error) => setFailure(error instanceof Error ? error.message : String(error)));
  });
  const identity = createMemo(() => ({
    session: library.session(),
    device: player.device(),
    policy: player.policy(),
  }));
  const enabled = () =>
    supported() &&
    !["dop", "bit-perfect"].includes(player.policy()) &&
    player.device() !== "@hqplayer";
  const volume = createDeviceVolume({
    identity,
    device: player.device,
    enabled,
    call: playbackDeviceVolume,
  });
  return (
    <DeviceVolumeView
      snapshot={volume.snapshot()}
      error={failure() || volume.error()}
      disabled={!enabled()}
      onChange={(value) => void volume.choose(value)}
    />
  );
}
