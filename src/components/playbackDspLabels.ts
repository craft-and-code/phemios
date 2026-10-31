import { createMemo } from "solid-js";
import { t } from "../i18n";
/** Labels for canonical effects controls and the generated-PCM observer. */
export function createDspLabels() {
  return createMemo<Record<string, string>>(() => ({
    "Crossfeed, convolution and protection": t("Crossfeed, convolution et protection"),
    "Advanced headphone crossfeed": t("Crossfeed avancé pour casque"),
    "Crossfeed preset": t("Profil de crossfeed"),
    Custom: t("Personnalisé"),
    light: t("Léger"),
    reference: t("Référence"),
    strong: t("Fort"),
    "Selecting a preset sets wet strength to 1. A larger feed attenuation makes crossfeed lighter.":
      t(
        "Choisir un profil règle le dosage à 1. Une atténuation plus élevée du canal opposé allège le crossfeed.",
      ),
    "Wet strength (0 = bypass)": t("Dosage traité (0 = désactivé)"),
    "Crossfeed cutoff (Hz)": t("Coupure du crossfeed (Hz)"),
    "Opposite-channel attenuation (dB)": t("Atténuation du canal opposé (dB)"),
    "Linked direct-path compensation": t("Compensation directe liée"),
    "Direct-path attenuation (dB)": t("Atténuation directe (dB)"),
    "Mono DC gain is compensated. Controls are checked against the selected preview clock.": t(
      "Le gain mono en continu est compensé. Les réglages sont vérifiés à la fréquence choisie pour l’aperçu.",
    ),
    "True-peak protection": t("Protection true peak"),
    "Ceiling (dBTP)": t("Plafond (dBTP)"),
    "Limiter latency": t("Latence du limiteur"),
    "Verification reserve": t("Réserve de vérification"),
    "Conservative filter bound": t("Borne conservatrice des filtres"),
    "Normalization reference": t("Référence de normalisation"),
    "No convolution IR loaded. Import a complete profile containing an IR.": t(
      "Aucune IR de convolution chargée. Importez un profil complet contenant une IR.",
    ),
    "Remove IR from draft": t("Retirer l’IR du brouillon"),
    "These are draft settings. Apply stores the profile for the next output opening.": t(
      "Ces réglages forment un brouillon. Appliquer enregistre le profil pour la prochaine ouverture de sortie.",
    ),
    "Source IR": t("IR originale"),
    "Prepared IR": t("IR préparée"),
    frames: t("trames"),
    "Rate-adaptation delay": t("Délai d’adaptation de fréquence"),
    "Leading silence L/R": t("Silence initial G/D"),
    "Impulse envelope": t("Enveloppe impulsionnelle"),
    "Prepared frequency response": t("Réponse fréquentielle préparée"),
    "Logarithmic frequency; left green, right blue.": t(
      "Fréquence logarithmique ; gauche en vert, droite en bleu.",
    ),
    "Produced DSP feedback": t("Retours du PCM produit par le DSP"),
    "DSP feedback is available during PCM playback with the current engine.": t(
      "Les retours DSP sont disponibles pendant la lecture PCM avec le moteur à jour.",
    ),
    "Generated PCM may lead listening by the queue depth. Input includes local source gain and volume; output follows protection.":
      t(
        "Le PCM produit peut précéder l’écoute selon la file de sortie. L’entrée inclut le gain local de source et le volume ; la sortie suit la protection.",
      ),
    "DSP input RMS L/R": t("RMS d’entrée DSP G/D"),
    "DSP output RMS L/R": t("RMS de sortie DSP G/D"),
    "Maximum input sample peak L/R": t("Crête échantillon maximale d’entrée G/D"),
    "Maximum output sample peak L/R": t("Crête échantillon maximale de sortie G/D"),
    "Applied local source gain": t("Gain local de source appliqué"),
    "Applied local volume": t("Volume local appliqué"),
    "Preventive attenuation": t("Atténuation préventive"),
    "Measured source peak": t("Crête source mesurée"),
    "Conservative source peak": t("Crête source conservatrice"),
    "Final guard interventions": t("Interventions de la garde finale"),
    "Convolution processing quantum": t("Quantum de traitement de convolution"),
    "Final convolution tail": t("Traîne finale de convolution"),
    "Limiter reduction / maximum": t("Réduction du limiteur / maximum"),
    "Maximum true peak before / after limiter": t("True peak maximal avant / après limiteur"),
    "RMS: 100 ms exponential window. Peaks and reductions are observations since opening. Device and DAC queues are not measured.":
      t(
        "RMS : fenêtre exponentielle de 100 ms. Les crêtes et réductions sont observées depuis l’ouverture. Les files du système et du DAC ne sont pas mesurées.",
      ),
  }));
}
