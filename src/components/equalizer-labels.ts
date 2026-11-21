import { createDspLabels } from "./playbackDspLabels";
import { createMemo } from "solid-js";
import { t } from "../i18n";
/** Shared translated labels for every canonical EQ host. */
export function createEqualizerLabels() {
  const dspLabels = createDspLabels();
  const labels = createMemo<Record<string, string>>(() => ({
    "Manual EQ changes apply live after validation. Imports and pending advanced settings still need Apply.":
      t(
        "Les modifications manuelles de l’EQ s’appliquent en direct après validation. Les imports et les réglages avancés en attente nécessitent encore Appliquer.",
      ),
    "Live EQ requires an updated native client. Apply remains available.": t(
      "L’EQ en direct nécessite une version native à jour. Appliquer reste disponible.",
    ),
    "Remove band": t("Supprimer la bande"),
    "Reset equalizer": t("Réinitialiser l’égalisation"),
    "Add band": t("Ajouter une bande"),
    "Rotary controls": t("Potentiomètres"),
    "Double-click the curve to add a band": t(
      "Double-cliquez sur la courbe pour ajouter une bande",
    ),
    Equalization: t("Égalisation et AutoEq"),
    "Q width": t("Largeur Q"),
    "Compatible filters, bass, treble and preamp use a short transition. Normalization, protection and output changes require playback to reopen.":
      t(
        "Les filtres compatibles, les graves, les aigus et le préampli changent avec une courte transition. La normalisation, la protection et la sortie nécessitent une réouverture de lecture.",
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
    "Equalizer display": t("Affichage de l’égaliseur"),
    Curve: t("Courbe"),
    Sliders: t("Réglettes"),
    "Double-click to reset to zero": t("Double-cliquez pour remettre à zéro"),
    Parametric: t("Paramétrique"),
    Graphic: t("Graphique"),
    Bands: t("Bandes"),
    Band: t("Bande"),
    Filter: t("Filtre"),
    Frequency: t("Fréquence"),
    Gain: t("Gain"),
    Width: t("Largeur"),
    "Control points": t("Points de réglage"),
    "Dotted line: control points": t("Pointillés : points de réglage"),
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
  return (text: string) => labels()[text] ?? dspLabels()[text] ?? text;
}

/** Album bindings take effect on subsequent source preparation, independently of live global edits. */
export function createAlbumEqualizerLabels() {
  const commonLabel = createEqualizerLabels();
  const label = (key: string) =>
    ({
      Equalization: t("Égalisation de l’album"),
      "Apply to playback": t("Enregistrer pour cet album"),
      "Load current profile": t("Recharger le profil de l’album"),
      "Preamp (dB)": t("Préampli de l’album (dB)"),
      "Compatible filters, bass, treble and preamp use a short transition. Normalization, protection and output changes require playback to reopen.":
        t(
          "La correction s’ajoute au profil d’écoute en mode DSP, pour les prochaines pistes préparées. Les marges de protection restent prioritaires.",
        ),
    })[key] ?? commonLabel(key);
  return label;
}
