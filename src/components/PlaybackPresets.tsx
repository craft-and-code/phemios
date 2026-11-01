import { createPlaybackDspScope } from "./playback-dsp-scope";
import { PresetLibrary } from "../../packages/ui";
import { playbackPresets } from "../platform/desktop";
import { useLibrary } from "../library/context";
import { t } from "../i18n";
/** One renderer-owned preset library; native Rust owns profiles and persistence. */
export function PlaybackPresets() {
  const library = useLibrary();
  const scope = createPlaybackDspScope(library.player);
  return (
    <PresetLibrary
      value={scope()}
      disabled={
        library.player.busy() ||
        library.player.isCd() ||
        library.player.policy() !== "dsp" ||
        library.player.device() === "@hqplayer"
      }
      call={playbackPresets}
      read={() => library.player.readProfile()}
      commit={(profile) => library.player.chooseProfile(profile)}
      labels={{
        title: t("Préréglages DSP"),
        refresh: t("Actualiser"),
        choose: t("Choisir un préréglage"),
        apply: t("Appliquer aux prochaines lectures"),
        name: t("Nom du préréglage"),
        save: t("Enregistrer le profil courant"),
        copy: t("Dupliquer"),
        rename: t("Renommer"),
        replace: t("Remplacer par le profil courant"),
        delete: t("Supprimer"),
        confirm: t("Confirmer"),
        cancel: t("Annuler"),
        import: t("Importer un préréglage JSON"),
        export: t("Exporter le préréglage"),
        download: t("Télécharger le JSON"),
        document: t("Préréglage JSON exporté"),
        tooLarge: t("Le préréglage est trop volumineux."),
      }}
    />
  );
}
