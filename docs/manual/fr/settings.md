# Personnaliser et partager

## Un espace à votre façon

La roue crantée ouvre les paramètres. Langue sélectionne français ou anglais. Apparence ajuste les couleurs et la taille générale des pochettes ; un thème peut être exporté, importé ou réinitialisé. Navigation masque, renomme et réordonne les menus et leurs séparateurs. Les noms personnalisés ne sont pas traduits automatiquement.

Dans **Raccourcis**, **Recherche** place le curseur dans le champ principal avec **⌘ + F** sur Mac ou **Ctrl + F** sur Windows et Linux. Ce raccourci est personnalisable. Avec Command ou Control, il fonctionne aussi depuis un autre champ de saisie, hors des dialogues. Les réglages sont conservés soit dès l’action, soit avec le bouton d’enregistrement proposé. Une erreur de sauvegarde reste visible : elle n’est pas une confirmation.

Pour ne plus voir les confirmations comme « Enregistré dans votre compte Aède », ouvrez **Messages** (la cloche en haut à droite) et décochez **Afficher les confirmations à l’écran**. Elles restent dans l’historique ; les erreurs continuent de s’afficher. Ce choix s’applique à tous les comptes de cet appareil.

Dans Lecture, Garder l’écran actif pendant la lecture demande temporairement au système de maintenir l’écran. La pause et l’arrêt libèrent la demande. Les politiques et capacités du système peuvent limiter ce comportement ; aucun réglage permanent de verrouillage n’est modifié.

Dans **Préférences → Bibliothèques**, **Albums mis en avant chez les artistes** choisit les pochettes à montrer dans les cartes et les listes d’artistes. Vous pouvez privilégier les parutions récentes ou anciennes, les derniers ajouts, les étoiles ou les favoris. Dans la ligne éditoriale, **Dernières parutions** place l’album le plus récent à droite. **Au hasard** renouvelle la sélection à l’ouverture de la vue. **Moins écoutés récemment** compte les lectures des pistes dans les 200 dernières entrées de l’historique de chaque bibliothèque. Quand cet historique est indisponible, les albums concernés sont classés par date de parution.

## Cache des visuels

Dans **Réglages → Bibliothèques → Cache des images**, choisissez un **Artiste** puis **Actualiser les visuels** pour retirer seulement ses photos, bannières, arrière-plans et logos du cache de cet appareil. Les visuels disponibles seront rechargés depuis la bibliothèque lors de leur prochain affichage, sans redémarrer Phémios. Les pochettes d’albums, les autres artistes et les fichiers originaux sont conservés. Ce bouton ne lance pas de recherche sur Internet.

**Vider les images** reste une purge globale du cache sur disque.

## Vocabulaire des étiquettes

Dans **Étiquettes**, utilisez **Trier les étiquettes de A à Z** pour un ordre alphanumérique : Tag 2 précède Tag 10. Glissez la poignée d’une ligne pour choisir votre propre ordre ; au clavier, sélectionnez la ligne puis utilisez **Alt + flèche haut/bas**. Les dix premières étiquettes sont proposées directement dans les champs d’ajout, en plus de l’autocomplétion. Choisir une étiquette conserve le texte encore en cours de saisie.

Pour retirer une suggestion, sélectionnez sa ligne puis **Supprimer l’étiquette sélectionnée du vocabulaire**. Les annotations déjà enregistrées restent intactes ; saisir puis enregistrer explicitement cette étiquette le rétablit. L’ordre et les exclusions de suggestions sont conservés sur cet appareil, séparément pour chaque compte et bibliothèque.

## Empreintes Chromaprint

Dans **Préférences → Sources externes**, sélectionnez les bibliothèques et cliquez sur **Calculer les empreintes Chromaprint** avec un compte administrateur Aède. La barre de progression indique les fichiers traités et les échecs par bibliothèque. Le calcul conserve les empreintes existantes et requiert `fpcalc` ou FFmpeg avec le support Chromaprint sur la machine qui héberge Aède. Il n’envoie aucune donnée à AcoustID.

## Identification AcoustID

Dans **Paramètres → Sources externes**, enregistrez votre **Clé utilisateur AcoustID**. Votre clé personnelle existante est disponible sur [votre compte AcoustID](https://acoustid.org/api-key). AcoustID l’exige pour les recherches à partir du 1er janvier 2027. Phémios la conserve dans sa configuration locale privée et le moteur Aède embarqué fournit la clé d’application. Pour une bibliothèque distante, configurez les deux clés sur son serveur Aède.

Quand vous demandez une identification, AcoustID reçoit les deux clés, l’empreinte et la durée. Le fichier audio reste sur votre machine.

## Contributions AcoustID

Vous pouvez donner des empreintes à la base publique AcoustID, pour aider d’autres personnes à identifier des éditions rares. Cette option est désactivée par défaut. Après l’activation de **Me proposer des pistes à envoyer à AcoustID** par un administrateur, Phémios liste les pistes qui ont une empreinte à jour et un enregistrement MusicBrainz confirmé. Rien n’est envoyé avant que vous ayez relu la liste, écarté ce que vous voulez et confirmé. Une contribution contient l’empreinte, la durée et l’identifiant MusicBrainz ; elle devient publique et est rattachée à votre compte AcoustID. Les noms de fichiers, les tags, les notes et l’historique d’écoute ne sont jamais envoyés. Une bibliothèque sur un serveur distant utilise les clés de ce serveur. Le service public est gratuit pour un usage non commercial.

## Pistes exclues des albums

L’onglet **Pistes exclues** retrouve les morceaux décochés dans les albums de la bibliothèque choisie, pour le compte connecté. Recochez une piste pour la réinclure dans la lecture de son album et les ajouts groupés. Les liens permettent d’ouvrir la piste ou l’album ; les résultats sont paginés par 50. **Actualiser** recharge les exclusions du compte.

Les fichiers audio et les listes de lecture déjà enregistrées restent inchangés. Un moteur ancien doit être mis à jour puis redémarré pour fournir cette recherche privée. L’info-bulle de la case indique l’action disponible : **Exclure** pour une piste incluse, **Inclure** pour une piste exclue.

## Plusieurs comptes, un catalogue

La connexion se fait directement depuis **Accueil → Connexion**, même si le moteur local est arrêté. Avant la connexion, seul un accueil neutre est affiché ; vos widgets personnels apparaissent après authentification. Saisir les identifiants démarre Aède avec la bibliothèque existante. Aucun passage par les Préférences n’est nécessaire pour se connecter.

Aède porte les comptes, permissions et règles de contrôle parental. Phémios les présente dans les réglages. Un administrateur peut limiter artistes, radios, podcasts et budgets d’écoute d’un compte supervisé ; les détails d’administration et de verrouillage sont dans le [manuel Aède](https://craft-and-code.github.io/aede/docs/fr/server/accounts.html).

Les dossiers et le catalogue peuvent être communs. Étiquettes personnelles, étoiles, favoris, historique et collections restent privés. Se déconnecter cache les données du compte précédent ; une lecture invitée n’adopte pas ses annotations.

## Sauvegarder ses choix

Sauvegarde exporte les préférences de présentation, organisation des menus, raccourcis et les podcasts/articles enregistrés du compte sélectionné sur cet appareil. L’import présente ce qui sera restauré.

Ce fichier n’est pas une sauvegarde de vos morceaux, ni un export intégral du compte Aède. Les mots de passe, clés API et règles parentales sont exclus. La sauvegarde du catalogue et des données serveur se fait avec [Aède](https://craft-and-code.github.io/aede/docs/fr/cli/backup.html). Conservez aussi une copie indépendante de votre musique.

## Où vont les fichiers téléchargés ?

Les téléchargements directs arrivent dans le dossier **Téléchargements** de votre système : textes complets des biographies et articles, épisodes de podcasts, notes personnelles, M3U, rapports JSON et images de spectres. Aucun sous-dossier Phémios, Local ou Serveur n’est ajouté. Un nom déjà présent reçoit un suffixe ; le fichier existant est conservé. Les fichiers téléchargés auparavant restent à leur emplacement initial.

Les exports **CSV**, **thèmes** et **sauvegardes de préférences** ouvrent toujours une fenêtre d’enregistrement : vous choisissez leur destination. La copie vers un lecteur externe conserve la destination explicitement sélectionnée. Les paroles récupérées par Aède et les données privées/cache de l’App gardent leur stockage propre.

## Traitements facultatifs de la musique native

Dans le mode DSP, activez la protection true peak et choisissez son plafond (−1 dBTP par défaut), chargez une réponse impulsionnelle WAV non compressée mono/stéréo ou réglez le crossfeed pour le casque. Ces traitements sont désactivés par défaut. La marge préventive réutilise une analyse FlacCompagnon actuelle si elle existe ; un pic inconnu conserve une réserve prudente. Les diagnostics de réduction et d’écrêtage indiquent les interventions réelles. Une correction FIR importante peut demander une forte atténuation. La protection conserve encore 0,5 dB de réserve interne ; elle ne garantit pas une sortie matérielle bit-perfect.

Relancez la lecture pour appliquer un nouveau profil avancé. Le WAV reste dans la session native courante, sans synchronisation de compte ni modification des fichiers audio. Son gain, son silence initial et sa phase sont conservés ; son adaptation à la fréquence de sortie ajoute un délai de filtrage et peut être refusée au-delà de 65 536 coefficients par canal. Le fichier est limité à 1 Mio. Pause et arrêt conservent leur rampe douce ; les transitions naturelles d’album conservent les historiques des effets. Les chaînes de fichiers très courts et la continuité matérielle demandent une validation distincte. CD, HQPlayer, mode Sans effets et DoP n’utilisent pas ces traitements.

## Compatibilité ALAC

Dans Réglages → Lecture, l’option de compatibilité ALAC, désactivée par défaut, suppose l’ordre Apple habituel de 3 à 8 canaux uniquement si le fichier ne déclare pas leur disposition. Elle est indépendante du DSP et s’applique à la prochaine piste ouverte ; les pistes déjà préparées gardent leur réglage précédent. Une disposition déclarée invalide ou contradictoire reste refusée. Le choix appartient au compte et à la source actifs. La lecture native de la bibliothèque et un moteur confirmant cette option sont nécessaires ; CD, DoP et HQPlayer conservent leurs propres parcours.

Dans Réglages → Lecture → Transitions PCM, choisissez une rampe de commande de 0 à 100 ms. La valeur par défaut reste 5 ms ; zéro désactive le lissage. La prochaine ouverture de sortie PCM native capture ce choix, indépendamment du DSP, y compris pour CD Audio. Les enchaînements naturels compatibles restent inchangés. DoP et HQPlayer conservent leurs parcours distincts.

## Fréquence d’écoute DSD

Dans Réglages → Lecture → Conversion DSD vers PCM, choisissez 88,2 kHz (par défaut), 176,4 kHz ou 352,8 kHz. Aède convertit directement le DSD d’origine ; le filtre d’écoute à 30 kHz reste identique. Une fréquence supérieure ne garantit pas une meilleure qualité sonore. Phémios adapte ensuite le PCM à la fréquence prise en charge par le périphérique.

Le choix est conservé pour le compte et la source actifs et s’applique aux prochaines pistes préparées, indépendamment du DSP. Un profil supérieur doit être confirmé par le moteur ; si celui-ci est trop ancien, mettez-le à jour ou choisissez 88,2 kHz. CD, DoP et HQPlayer conservent leurs parcours distincts. Ce réglage de lecture ne change pas les recettes de transfert : les conversions Phémios restent à 88,2 kHz ; la CLI Aède propose séparément `--dsd-pcm-rate` pour les copies FLAC/WAV. Une mise à jour des sources ne reconstruit pas une application déjà installée.

Si les préférences audio sont illisibles, leurs données restent intactes et une erreur est affichée. Le profil de lecture temporaire revient aux valeurs par défaut, y compris DSP, répétition, chevauchement et volume, sans reprendre les réglages d’un autre compte. Les sorties existantes conservent la durée de vie de leurs réglages capturés.

## Égaliseur paramétrique

Le DSP natif de la bibliothèque propose de 1 à 32 bandes sélectionnables, avec six bandes initiales et l’égaliseur désactivé par défaut. Chaque bande possède un type, une fréquence, un Q et un gain lorsque le type le permet. Un Q plus élevé resserre une cloche ou un coupe-bande. Réduire le nombre de bandes conserve les réglages masqués et les désactive. Réinitialiser restaure explicitement les six bandes neutres initiales.

Les réglages prennent effet à la prochaine ouverture de sortie : relancer la lecture pour appliquer le nouveau profil. Les fréquences actives doivent rester sous la moitié de la fréquence de sortie. Les corrections positives et les réserves pour les transitoires peuvent réduire le gain appliqué ; la protection true peak finale est une option distincte. Ces réglages d’écoute ne modifient ni fichiers ni analyses source et restent indisponibles sans effets, en DoP, pour les CD et les sorties externes.

L’index alphabétique de la vue Albums apparaît en liste/grille à partir de 1000 albums. Dans Bibliothèques, changez ce seuil (0 le masque). Cliquez ou glissez sur les lettres ; la lettre courante s’agrandit au toucher.

Les tirettes Graves, Aigus et Préamplification affichent leur valeur pendant le déplacement et modifient la lecture DSP en cours par une courte transition. Un double-clic remet la valeur à zéro. La courbe EQ utilise la réponse calculée dans Aède : déplacez les points ou les poignées de Q, et double-cliquez sur la courbe (ou utilisez Ajouter une bande) pour ajouter un point paramétrique. Potentiomètres propose les mêmes bandes sous forme de cadrans. Le brouillon EQ doit toujours être appliqué à la lecture. Les changements de normalisation, de protection et de sortie suivent leur cycle de réouverture.

Dans Lecture, l’icône disque bascule vers Pochette et détails : grande pochette, format source, sortie et crédits. Les niveaux RMS/crêtes sont ceux de la première paire de canaux avant le volume local ; les modes qui ne fournissent pas de mesure l’indiquent. La pochette suit la souris ; l’orientation de l’appareil est automatique quand elle est disponible et autorisée, avec une demande au cours d’une interaction si le système l’exige. Le réglage de réduction des animations la désactive.

L’égaliseur commence avec six bandes neutres. La croix de chaque bande permet de la supprimer ; Réinitialiser l’égalisation remet six bandes neutres sans changer le reste du DSP. Les anciens profils personnalisés gardent leur nombre de bandes. Les changements restent dans le brouillon jusqu’à leur application.

L’index A–Z occupe la marge gauche existante, sur la hauteur visible sous l’en-tête, et reste fixe pendant le défilement. Il se masque si la hauteur ou la marge sont insuffisantes. L’icône Pochette et détails rejoint les icônes verticales de Lecture. La pochette et les autres scènes se remplacent et gardent leurs commandes au même endroit. L’inclinaison suit la souris dans toute l’App ; sur un appareil nécessitant une autorisation, une interaction dans l’App permet d’autoriser les mouvements. Le réglage système de réduction des animations reste respecté.

Au redémarrage, la piste restaurée affiche sa forme d’onde et sa position sauvegardée dans la barre de lecture dès que les données sont disponibles. La lecture attend votre clic sur Play ; le déplacement dans l’onde reste désactivé tant que le lecteur est à l’arrêt.

Le seuil de l’index alphabétique s’applique aussi aux vues Coffrets, Compilations et Compositeurs, selon le nombre total d’albums de la bibliothèque. Dans Compositeurs, les lettres suivent les noms des compositeurs. La pochette de Lecture peut aussi varier légèrement de taille selon le niveau sonore mesuré ; la pause et le réglage de réduction des animations arrêtent cet effet.

L’index suit le tri inverse (Z–A). Dans Préférences → Bibliothèques, les albums et les artistes ont des seuils indépendants, de 1000 et 200 par défaut. La valeur 0 masque l’index concerné. L’index des artistes utilise le défilement des cartes sans déplacer la page entière.

Le panneau de profil par album et le résumé de profil dans Lecture sont masqués en attendant une gestion DSP centralisée. Les associations d’album enregistrées restent actives dans Aède ; les réglages DSP globaux restent dans les préférences Lecture.

## Connexion et délai d’inactivité

Dans Accueil, le widget du profil affiche **Connexion** lorsqu’aucun compte n’est connecté. **Changer de compte**, à côté de Local ou Serveur, rouvre la fenêtre de connexion. L’icône **Se déconnecter** retire la session courante ; l’ancien bouton au bas du menu latéral est supprimé.

Préférences → Comptes permet de choisir la déconnexion automatique après 5, 15, 30, 60 ou 120 minutes d’inactivité, ou **Jamais**. Le délai par défaut est de 30 minutes et reste propre à cet appareil. La lecture en cours empêche cette déconnexion ; les expirations absolues et révocations du serveur restent applicables.

Pour les assistants, consultez la [section MCP](../../mcp/fr/index.html).
