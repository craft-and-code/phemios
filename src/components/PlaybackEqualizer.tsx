import { createDspLabels } from "./playbackDspLabels";
import { createMemo } from "solid-js";
import { EqualizerEditor } from "../../packages/ui";
import { useLibrary } from "../library/context";
import { interfaceProfileIdentity } from "../library/account-preferences";
import { playbackProfile } from "../platform/desktop";
import { t } from "../i18n";
/** The common renderer edits complete Aède profiles; this host only supplies its owner. */
export function PlaybackEqualizer() {
  const library = useLibrary();
  const dspLabels = createDspLabels();
  const labels = createMemo<Record<string, string>>(() => ({
    Equalization: t("Égalisation et AutoEq"),
    "Q width": t("Largeur Q"),
    "Compatible filter changes use a short transition. Gain, protection and output changes apply when playback reopens.":
      t(
        "Les changements de filtres compatibles utilisent une courte transition. Le gain, la protection et la sortie changent à la prochaine ouverture de lecture.",
      ),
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
    "Outside displayed frequency range": t("Hors de la plage de fréquences affichée"),
    "Drag points to change frequency and gain. Arrow keys adjust them; Shift is finer, Alt+Up/Down adjusts Q. Escape cancels a drag.":
      t(
        "Déplacez les points pour régler fréquence et gain. Les flèches les ajustent ; Maj affine le pas, Alt+haut/bas règle Q. Échap annule le déplacement.",
      ),
    "Import AutoEq parametric text": t("Importer un fichier paramétrique AutoEq"),
    "Import replaces the selected channel’s parametric filters and the global preamp. Preview first, then Apply to playback.":
      t(
        "L’import remplace les filtres paramétriques du canal choisi et le préampli global. Prévisualisez puis appliquez à la lecture.",
      ),
    "AutoEq text file": t("Fichier texte AutoEq"),
    "AutoEq parametric text": t("Texte paramétrique AutoEq"),
    "Correction name": t("Nom de la correction"),
    "Headphone / model": t("Casque / modèle"),
    "Measurement source": t("Source des mesures"),
    "Target curve": t("Courbe cible"),
    "Source URL": t("URL de la source"),
    "Data version": t("Version des données"),
    "Explicitly combine with the loaded convolution": t(
      "Combiner explicitement avec la convolution chargée",
    ),
    "Preview imported correction": t("Prévisualiser la correction importée"),
    "Imported correction": t("Correction importée"),
    "Modified from import": t("Modifiée depuis l’import"),
    "Original imported controls": t("Réglages d’origine importés"),
    "AutoEq text exceeds the supported size.": t("Le texte AutoEq dépasse la taille autorisée."),
    "Search AutoEq profiles": t("Rechercher des profils AutoEq"),
    "Search uses the shared local cache. A missing catalogue or an explicit refresh downloads the pinned index; only Download fetches a selected correction. Apply remains separate.":
      t(
        "La recherche utilise le cache local commun. Un catalogue absent ou une actualisation explicite télécharge l’index de référence ; seul Télécharger récupère la correction choisie. L’application reste séparée.",
      ),
    Search: t("Rechercher"),
    "Refresh catalogue": t("Actualiser le catalogue"),
    Results: t("Résultats"),
    "Cached catalogue": t("Catalogue en cache"),
    "Downloaded catalogue": t("Catalogue téléchargé"),
    "Data revision": t("Révision des données"),
    "Prepared correction": t("Correction préparée"),
    "Choose a correction": t("Choisir une correction"),
    "Previous results": t("Résultats précédents"),
    "Next results": t("Résultats suivants"),
    "Download and preview correction": t("Télécharger et prévisualiser la correction"),
    "Measurement variants remain distinct. Unspecified targets are not inferred from the measurement rig. Unsupported controls are refused without replacing the draft.":
      t(
        "Les variantes de mesures restent distinctes. Une cible absente n’est pas déduite du banc de mesure. Les réglages non pris en charge sont refusés sans remplacer le brouillon.",
      ),
    "Global preamp preview": t("Aperçu du préampli global"),
  }));
  return (
    <EqualizerEditor
      initiallyOpen
      scope={`${interfaceProfileIdentity()}:${library.player.profileRevision()}:${JSON.stringify(library.player.dsp())}`}
      disabled={
        library.player.busy() ||
        library.player.isCd() ||
        library.player.policy() !== "dsp" ||
        library.player.device() === "@hqplayer"
      }
      read={() => library.player.readProfile()}
      inspect={(text, rate) => playbackProfile(text, null, rate)}
      operate={(text, operation) => playbackProfile(text, null, null, operation)}
      commit={(text) => library.player.chooseProfile(text)}
      label={(text) => labels()[text] ?? dspLabels()[text] ?? text}
    />
  );
}
