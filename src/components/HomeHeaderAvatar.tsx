import { useLibrary } from "../library/context";
import { createCurrentAccountAvatar } from "./current-account-avatar";
import { HomeHeaderAvatarView } from "./HomeHeaderAvatarView";
/** The Home shortcut and sidebar share the same current-account avatar. */
export function HomeHeaderAvatar(props: { active?: boolean | undefined }) {
  const avatar = createCurrentAccountAvatar(useLibrary());
  return (
    <HomeHeaderAvatarView
      name={avatar.name()}
      avatarUrl={avatar.profile()?.avatarUrl}
      avatarInstrument={avatar.profile()?.avatarInstrument}
      identity={avatar.profile()?.identity ?? avatar.identity()}
      active={props.active}
    />
  );
}
