import { t } from "../i18n";
import { Feedback } from "./Feedback";
import { useLibrary } from "../library/context";

/** Resident controllers report failures even when their settings or source view is closed. */
export function ApplicationFeedback() {
  const library = useLibrary();
  return (
    <>
      <Feedback error title={t("Diffusion TV")} message={library.presentation.error()} />
      <Feedback error title={t("Sorties réseau")} message={library.networkAudio.error()} />
      <Feedback error title="MTV" message={library.mtv.error()} />
      <Feedback error title={t("Lecture vidéo")} message={library.albumVideo.error()} />
      <Feedback error message={library.idleSession.error()} />
    </>
  );
}
