import { createMemo } from "solid-js";
import { t } from "../i18n";
/** Labels for canonical effects controls and the generated-PCM observer. */
export function createDspLabels() {
  return createMemo<Record<string, string>>(() => ({
    "Driver output delay estimate (ms)": t("Délai de sortie estimé par le pilote (ms)"),
    "Device callback block (ms)": t("Bloc du rappel audio (ms)"),
    "Live filter target headroom": t("Marge cible des filtres en cours de modification"),
    "Filter transition remaining": t("Transition de filtres restante"),
    "Playback and normalization": t("Lecture et normalisation"),
    Normalization: t("Normalisation du profil"),
    off: t("Désactivée"),
    track: t("Piste"),
    album: t("Album"),
    standard: t("Standard"),
    high: t("Élevée"),
    "Loudness target (LUFS)": t("Cible de loudness (LUFS)"),
    "Output rate (Hz)": t("Fréquence de sortie (Hz)"),
    "Automatic device rate": t("Fréquence automatique du périphérique"),
    "Resampling quality": t("Qualité du rééchantillonnage"),
    "Playback reserve (ms)": t("Tampon de lecture (ms)"),
    "Applied when playback reopens. A larger reserve increases startup and recovery latency; high quality uses more CPU only when resampling.":
      t(
        "Les réglages de rendu s’appliquent à la réouverture de la lecture. Un tampon accru augmente l’attente au démarrage et à la reprise ; la qualité élevée utilise davantage de CPU lors du rééchantillonnage.",
      ),
    "Playback integrity and reserve": t("Intégrité et tampon de lecture"),
    "Decoded source structure": t("Structure de la source décodée"),
    "Decoded audio frame checksums": t("Sommes de contrôle des trames audio décodées"),
    "Original PCM MD5": t("MD5 du PCM original"),
    "Received PCM SHA-256 before DSP": t("SHA-256 du PCM reçu avant DSP"),
    "Queued / capacity (ms)": t("En attente / capacité (ms)"),
    "Missing source frames / driver underruns": t(
      "Trames sources manquantes / sous-alimentations du pilote",
    ),
    pending: t("En cours"),
    verified: t("Vérifié"),
    missing_reference: t("Référence absente"),
    unsupported: t("Non qualifié"),
    failed: t("Échec"),
    partial: t("Partiel"),
    audio_stream: t("Flux audio"),
    image_selection: t("Programme sélectionné"),
    epoch: t("Époque"),
    "Integrity scopes are separate. Unsupported or missing references are not verified. Queue counters do not measure DAC output.":
      t(
        "Les périmètres d’intégrité sont distincts. Une preuve non qualifiée ou sans référence n’est pas vérifiée. Les compteurs ne mesurent pas la sortie du DAC.",
      ),
    "Source verification is unavailable for this route.": t(
      "La vérification de source est indisponible sur ce chemin.",
    ),
    "No transport comparison is available for this route.": t(
      "Aucune comparaison du transport n’est disponible sur ce chemin.",
    ),

    "Crossfeed, convolution and protection": t("Crossfeed, convolution et protection"),
    "Opposite-ear delay (µs)": t("Délai vers l’oreille opposée (µs)"),
    "Head-shadow slope (dB/octave)": t("Pente de l’ombre acoustique (dB/octave)"),
    "EQ level compensation": t("Compensation de niveau après EQ"),
    "Match estimated EQ level": t("Compenser le niveau estimé de l’EQ"),
    "Prepared compensation (dB)": t("Compensation calculée (dB)"),
    "Fixed pink-spectrum estimate, bounded to ±12 dB. Programme loudness can differ; clipping protection takes priority.":
      t(
        "Estimation fixe sur spectre rose, limitée à ±12 dB. Le loudness du programme peut différer ; la protection contre la saturation reste prioritaire.",
      ),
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
