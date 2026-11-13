import { createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { useLibrary } from "../library/context";
import {
  accountPreferenceOwner,
  interfacePreferences,
  interfaceProfileIdentity,
  interfaceProfileOwner,
} from "../library/account-preferences";
import { homePreferenceKey, parseHomeSettings } from "../home/settings";
import { HomeHeaderAvatarView } from "./HomeHeaderAvatarView";
/** Read only the current shared projection; the existing Home controller remains the sole avatar writer. */
export function HomeHeaderAvatar(props: { active?: boolean | undefined }) {
  const library = useLibrary(),
    [revision, setRevision] = createSignal(0);
  const identity = createMemo(() => ({ session: library.session(), source: library.source() }));
  onMount(() => {
    const update = () => setRevision((value) => value + 1);
    window.addEventListener("phemios-settings-loaded", update);
    window.addEventListener("phemios-setting-save", update);
    onCleanup(() => {
      window.removeEventListener("phemios-settings-loaded", update);
      window.removeEventListener("phemios-setting-save", update);
    });
  });
  const profile = createMemo(() => {
    revision();
    const held = identity();
    if (
      !held.session ||
      interfaceProfileOwner() !== accountPreferenceOwner(held.session, held.source)
    )
      return undefined;
    try {
      const raw = interfacePreferences.getItem(homePreferenceKey);
      return {
        identity: interfaceProfileIdentity(),
        avatarUrl: raw === null ? undefined : parseHomeSettings(JSON.parse(raw)).avatarUrl,
      };
    } catch {
      return undefined;
    }
  });
  return (
    <HomeHeaderAvatarView
      name={library.savedSettings.accountName() ?? ""}
      avatarUrl={profile()?.avatarUrl}
      identity={profile()?.identity ?? identity()}
      active={props.active}
    />
  );
}
