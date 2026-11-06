# Radios, podcasts et CD

## Trouver une radio

Radio consulte Radio Browser indépendamment d’une connexion à Aède. Choisissez un pays avec le globe et explorez ses stations. Un glissement rapide continue de faire tourner le globe, qui ralentit jusqu’à s’arrêter ; reprenez-le pour interrompre le mouvement. La flèche circulaire du globe recentre votre pays proposé ; les résultats dépendent des informations publiées par les stations.

Cliquez sur une station pour écouter. Glisser le cadran coupe la station et fait entendre le son d’accordage ; relâcher lance la station choisie. Les favoris se trouvent sous le globe et appartiennent au compte. Sans compte, la recherche et l’écoute restent utilisables, sans vos favoris personnels. Un flux peut être indisponible ou incompatible même si sa fiche existe.

## S’abonner à un podcast

Dans **Podcasts → Découvrir**, parcourez les 50 podcasts populaires du pays choisi ou recherchez un nom/auteur. Cliquez sur une pochette pour afficher ses épisodes à la place de la galerie. Utilisez **Lire** sur un épisode pour l’écouter avant de vous abonner ; le bouton **S’abonner** enregistre séparément le podcast consulté. **Retour aux podcasts** retrouve la galerie. Chaque carte propose aussi un lien Apple. Votre recherche reste disponible au retour dans la vue pendant la session de l’application ; changer de compte ou de bibliothèque l’efface. Le catalogue demande Internet et une version native compatible de Phémios.

**Ouvrir un flux** accepte une adresse RSS ou un lien partagé depuis Apple Podcasts. **Consulter les épisodes** ouvre le même aperçu, sans abonnement ni lecture automatique ; vous pouvez ensuite vous abonner. Les autres pages web ne sont pas forcément des flux RSS. **Mes abonnements** conserve vos podcasts enregistrés. Sélectionnez-en un pour consulter ses épisodes, l’actualiser ou vous désabonner. Si d’anciens abonnements n’ont pas de pochette, utilisez **Récupérer les pochettes manquantes** à côté du nombre d’abonnements. Les épisodes écoutés sont distingués et le téléchargement permet de conserver un épisode sur la machine. Les épisodes sont affichés par pages de 25 ; les flèches parcourent les épisodes conservés sans recharger le flux.

Les abonnements et l’état d’écoute sont privés par compte sur cet appareil et inclus dans la sauvegarde Phémios du compte sélectionné. Le désabonnement demande confirmation.

La pause fonctionne aussi pendant la préparation d’un épisode, avant le début du son. Reprendre relance explicitement cette préparation si le lecteur n’avait pas encore créé sa source audio.

## Lire un CD ou une image

CD audio fonctionne sans serveur Aède et sans enregistrement d’utilisation par compte. Branchez un lecteur, insérez un CD audio, puis choisissez le disque. Sans matériel reconnu, les commandes correspondantes restent indisponibles. Le bouton Éjecter se trouve dans l’en-tête, entre Ouvrir une image CUE et Actualiser. Il reste désactivé sans lecteur détecté et pendant la lecture du disque sélectionné. Un lecteur vide ou un disque illisible ne bloque plus son éjection. Actualiser permet de relancer la détection même sans disque. Le bouton Lecture du disque et celui de la piste en cours deviennent Pause ; une fois en pause, ils reprennent la lecture au même endroit.

Ouvrir une image permet de choisir un CUE accompagné de BIN, WAV ou FLAC. APE nécessite FFmpeg/FFprobe installés. Ce n’est pas un outil d’extraction ni de modification du disque. Les comptes supervisés conservent leurs restrictions d’écoute.

Sur macOS, l’ouverture automatique de Musique à l’insertion d’un CD se règle dans **Réglages Système → CD et DVD**. Le lecteur optique doit être connecté pour voir cette rubrique. Choisissez l’action qui n’ouvre aucune application pour les CD de musique (Ignorer). Ce réglage concerne macOS ; Phémios ne le modifie pas. Voir [l’aide Apple](https://support.apple.com/fr-fr/guide/mac-help/mchlp1354/mac).

Des coupures peuvent provenir d’un retard de lecture du disque, d’une autre application accédant au lecteur, de la sortie audio ou de la charge du Mac. Une réinsertion réussie ne suffit pas à identifier la cause. Pour un essai reproductible, fermez les autres lecteurs audio et évitez les compilations pendant l’écoute ; notez le disque, la piste, le moment, le lecteur et la sortie utilisés si le défaut revient.

La dernière piste n’a plus de trait de séparation en dessous. La forme d’onde se construit progressivement à partir de l’audio déjà lu pendant l’écoute ; la pause la conserve et les portions non lues après un saut restent vides. Aucune analyse préalable de tout le CD n’est lancée.

Sur macOS, Linux et Windows, les titres et interprètes CD-Text s’affichent automatiquement quand le disque et le lecteur les fournissent (ASCII/Latin-1). Sans texte compatible, les noms « Piste N » restent affichés et la lecture audio reste disponible. Il s’agit d’informations inscrites sur le disque, sans recherche en ligne. Cette lecture locale des métadonnées ne nécessite ni compte ni logiciel supplémentaire. Les titres CUE restent disponibles. Les essais matériels Linux/Windows et la vérification de CD-Text sur un vrai disque restent à réaliser ; certains lecteurs ne fournissent pas ces informations.

Si des noms manquent sur un CD physique, Phémios tente automatiquement de les compléter avec MusicBrainz dès sa détection dans la vue CD Audio. Aucun compte Aède n’est nécessaire. Seule la table des pistes est envoyée, jamais le son ni le chemin du lecteur. Les noms inscrits sur le CD restent prioritaires. Sans connexion, sans correspondance exacte ou si les éditions se contredisent, « Piste N » reste affiché et la lecture reste possible. Les images CUE ne déclenchent pas cette recherche. Les réponses sont conservées temporairement en mémoire pendant l’exécution de Phémios.

## Préparer une sortie concert

Concerts recherche les dates disponibles pour les artistes via JamBase. Renseignez votre clé dans Paramètres → Sources externes. Le plafond local limite les appels gratuits ; l’absence de résultat n’établit pas qu’un artiste ne se produit jamais. Les conditions et limites du fournisseur s’appliquent.

Dans Podcasts, Découvrir et Mes abonnements affichent toutes les vignettes reçues, sans flèches de pages pour la galerie. Une sélection montre pochette, titre, auteur et épisodes ; l’abonnement reste une action distincte. Découvrir propose jusqu’à 100 podcasts du classement Apple ou 200 résultats de recherche après mise à jour native. Inverser le classement montre le bas de ce classement reçu, pas les podcasts les moins populaires du monde. Les épisodes gardent leur pagination propre.
