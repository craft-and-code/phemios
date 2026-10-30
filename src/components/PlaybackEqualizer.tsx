import { createMemo } from "solid-js";
import { EqualizerEditor } from "../../packages/ui";
import { useLibrary } from "../library/context";
import { interfaceProfileIdentity } from "../library/account-preferences";
import { playbackProfile } from "../platform/desktop";
import { t } from "../i18n";
/** The common renderer edits complete Aède profiles; this host only supplies its owner. */
export function PlaybackEqualizer() {
  const library = useLibrary();
  const labels = createMemo<Record<string, string>>(() => ({
    Equalization: t("Égalisation"),
    "Load current profile": t("Charger le profil courant"),
    "Display rate": t("Fréquence d’affichage"),
    "Apply to playback": t("Appliquer à la lecture"),
    Enabled: t("Activé"),
    "Linked channels": t("Canaux liés"),
    Channel: t("Canal"),
    "Both channels": t("Deux canaux"),
    "Left channel": t("Canal gauche"),
    "Right channel": t("Canal droit"),
    Mode: t("Mode"),
    Parametric: t("Paramétrique"),
    Graphic: t("Graphique"),
    Bands: t("Bandes"),
    Band: t("Bande"),
    Filter: t("Filtre"),
    Frequency: t("Fréquence"),
    Gain: t("Gain"),
    Width: t("Largeur"),
    "Frequency response": t("Courbe de réponse"),
    "Theoretical response at": t("Réponse théorique à"),
    "Left / right, display ±24 dB": t("Gauche / droite, affichage ±24 dB"),
    "Modes retain their settings. The actual output clock is checked again at playback.": t(
      "Les modes conservent leurs réglages. La fréquence de sortie réelle est vérifiée à la lecture.",
    ),
    "Unapplied changes": t("Modifications non appliquées"),
    bell: t("Cloche"),
    low_shelf: t("Plateau grave"),
    high_shelf: t("Plateau aigu"),
    high_pass: t("Passe-haut"),
    low_pass: t("Passe-bas"),
    notch: t("Coupe-bande"),
  }));
  return (
    <EqualizerEditor
      scope={`${interfaceProfileIdentity()}:${library.player.profileRevision()}:${JSON.stringify(library.player.dsp())}`}
      disabled={
        library.player.busy() ||
        library.player.isCd() ||
        library.player.policy() !== "dsp" ||
        library.player.device() === "@hqplayer"
      }
      read={() => library.player.readProfile()}
      inspect={(text, rate) => playbackProfile(text, null, rate)}
      commit={(text) => library.player.chooseProfile(text)}
      label={(text) => labels()[text] ?? text}
    />
  );
}
