import { t } from "../i18n";
import { createCloudinaryPreferences, uploadShareCard } from "../library/cloudinary";
import { ShareNowPlayingView } from "./ShareNowPlayingView";
import type { ShareCard } from "../library/share-card";
import { getRuntimeInfo, isNative, downloadShareCard, openExternalLink } from "../platform/desktop";
/** Native Downloads bypasses WebKit's unsupported blob download handoff. */
export function ShareNowPlaying(
  props: ShareCard & { onCopy?: ((text: string) => Promise<void>) | undefined },
) {
  const settings = createCloudinaryPreferences();
  return (
    <ShareNowPlayingView
      {...props}
      onOpen={openExternalLink}
      hostingError={settings.error()}
      onHost={
        settings.value()
          ? async (blob, signal) => {
              if (
                isNative() &&
                !(await getRuntimeInfo()).capabilities?.includes("cloudinary_share_upload")
              )
                throw Error(t("Mettez à jour Phémios pour activer l’envoi Cloudinary."));
              return uploadShareCard(blob, settings.value()!, signal);
            }
          : undefined
      }
      onDownload={isNative() ? downloadShareCard : undefined}
    />
  );
}
