import { createCloudinaryPreferences } from "../library/cloudinary";
import { SocialAccountsView } from "../components/SocialAccountsView";
import { openExternalLink } from "../platform/desktop";
/** Keep browser account sessions outside Phémios credentials and Aède account storage. */
export function SettingsSharing() {
  const settings = createCloudinaryPreferences();
  return (
    <SocialAccountsView
      onOpen={openExternalLink}
      cloudinary={settings.value()}
      cloudinaryError={settings.error()}
      onCloudinary={settings.save}
    />
  );
}
