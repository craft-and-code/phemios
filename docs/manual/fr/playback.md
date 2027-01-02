# Écouter et composer sa séance

Le lecteur du bas reste disponible pendant la navigation. Sa pochette ouvre l’album ; le titre ouvre la piste et le nom d’artiste sa page. La barre du bas peut lancer la liste construite dans Listes de lecture, ou la sélection visible compatible.

Par défaut, le mode DSP demande une normalisation de volume par album ; les réglages de graves et d’aigus restent neutres. Le réglage neutre ne cherche pas à colorer le son. Sans gain ou mesure de normalisation exploitable, ou si la correction est faible, la différence avec Sans DSP peut être imperceptible. Le changement de route conserve la file et la position de reprise, avec réouverture contrôlée de la sortie et rampe si nécessaire. L’entrée en DSP prépare un étage neutre prêt pour les filtres en direct avant de placer du PCM dans le tampon. Le fondu n’est utilisé qu’en mode DSP avec une durée supérieure à zéro.

## Retrouver sa séance

La file de lecture est conservée localement pour le même compte et la même politique de visibilité. Après reconnexion, elle retrouve son ordre, la piste courante et sa position, sans lancer le son. Cliquez sur Play dans le lecteur du bas pour reprendre. Vider la file efface aussi cette reprise. Les CD et HQPlayer ne sont pas inclus dans cette première version de sauvegarde.

À la fermeture normale, Phémios attend la pause et sauvegarde la position confirmée. Après un arrêt forcé ou un plantage, seule la dernière sauvegarde terminée peut être retrouvée. La reprise exige une version native compatible ; une ancienne App demande une mise à jour au lieu de recommencer au début.

## Égalisation et préréglages partagés

Dans Lecture, sélectionnez l’icône de potentiomètre **Réglages DSP**, en haut de la colonne des scènes à gauche. L’égaliseur est directement accessible dans **Égalisation et traitements avancés**. Le profil courant est chargé à l’ouverture ; **Charger le profil courant** permet de le relire. Choisissez le mode DSP pour activer ces outils. Dans les modes **Graphique 10**, **Graphique 15** et **Graphique 31**, **Affichage de l’égaliseur** permet de régler les mêmes fréquences sur la **Courbe** ou avec les **Réglettes**. La courbe s’affiche initialement. **Paramétrique** affiche la courbe et ses 1 à 32 bandes, six initialement. Les canaux sont liés par défaut ; dissociez-les pour régler la gauche et la droite séparément. Changer de mode ou relier les canaux conserve leurs réglages inactifs. Les modifications manuelles de l’EQ s’appliquent automatiquement après validation, avec une transition préparée des filtres. Les curseurs graphiques, potentiomètres et points suivent le déplacement ; les champs numériques valident leur modification au changement ou à la sortie du champ. Les imports et brouillons avancés en attente nécessitent encore Appliquer. Les corrections d’album restent à enregistrer pour les prochaines pistes préparées. Le PCM déjà en tampon ajoute un délai de réaction audible.

Si le client natif ne prend pas encore en charge l’édition en direct, Appliquer reste disponible et un message demande sa mise à jour. Un simple rechargement de l’interface ne met pas à jour cette partie native.

Les courbes présentent les filtres individuels et les réponses cumulées gauche/droite calculées par Aède. La fréquence d’affichage est théorique et ne constitue pas une mesure matérielle ; la lecture vérifie à nouveau la fréquence de sortie réelle. Le tracé affiche ±24 dB. Un filtre actif au-delà de Nyquist est refusé. Sur un filtre en cloche, déplacer une poignée verticalement renforce ou atténue sa bande. Le préampli et le volume règlent le niveau général. Lorsque la protection true peak est activée, elle réduit le niveau si le signal filtré dépasse son plafond.

Les préréglages DSP appartiennent à la bibliothèque locale commune d’Aède pour l’utilisateur du système, également utilisée par la CLI et FlacCompagnon. Enregistrer un préréglage ne l’applique pas automatiquement à un autre lecteur ouvert. Les profils complets conservent les modes graphiques et paramétriques, les canaux indépendants et les données de convolution intégrées.

En mode graphique, double-cliquez sur une réglette pour remettre cette fréquence à 0 dB.

Pour entendre plus vite les réglages en direct, ouvrez **Lecture et normalisation** sous l’égaliseur, puis choisissez **Utiliser le tampon minimal**. Appliquez le profil et relancez la lecture pour engager ce réglage. Le moteur actuel propose 100 ms. Le réglage par défaut de 500 ms tolère mieux les retards de traitement. Le périphérique et les traitements sélectionnés ajoutent leur propre délai.

### Import AutoEq local et points de la courbe

Ouvrez Importer un fichier paramétrique AutoEq, sélectionnez un texte UTF-8 ou collez son contenu, puis renseignez si besoin casque/modèle, source des mesures, cible, URL et version des données. La prévisualisation remplace les filtres paramétriques du canal choisi et le préampli global dans le brouillon. Le préampli est présenté séparément des courbes d’égalisation. Une convolution chargée exige une confirmation de combinaison. Appliquez ensuite explicitement à la lecture. Un fichier invalide ou non pris en charge conserve le dernier brouillon valide ; aucun téléchargement de données n’est automatique. Si la lecture du fichier échoue, l’ancien texte ne peut pas être importé avant une modification explicite ou une nouvelle sélection réussie. Le nom automatique suit le fichier choisi ; un nom personnel est conservé.

Les points règlent fréquence et gain ; les fréquences graphiques restent fixes. Les flèches ajustent fréquence/gain, Maj affine le pas et Alt+haut/bas règle Q en mode paramétrique. Un déplacement purement vertical conserve la fréquence, même hors de la plage affichée. Les pas de fréquence au clavier respectent les limites des paramètres ; un dépassement actif de Nyquist est refusé. Échap ou l’annulation du geste restaure le brouillon précédent. L’origine et les réglages importés sont conservés dans les préréglages ; le cœur partagé signale les modifications. Une correction issue de mesures externes n’est pas une mesure de votre exemplaire du casque.

### Rechercher et télécharger des profils AutoEq

Dans cette même section, ouvrez **Rechercher des profils AutoEq**. Saisissez un modèle (HD650/HD 650 et les variantes de ponctuation sont acceptés), puis Rechercher. La première recherche télécharge l’index de référence ; les suivantes utilisent le cache local commun. Actualiser le catalogue recharge explicitement cette même révision. Les termes de recherche restent locaux et la navigation ou la lecture ne consulte aucun catalogue en ligne.

Choisissez la variante de mesure exacte, puis Télécharger et prévisualiser la correction. Seul le fichier paramétrique public choisi est demandé ; une sélection en cache fonctionne hors ligne. Une convolution chargée demande une combinaison explicite. Contrôlez les courbes, le préampli global et l’origine/révision avant Appliquer à la lecture. Rechercher ou télécharger n’applique rien et ne remplace aucun préréglage nommé. Les erreurs de réglages, de réseau ou de cache conservent le brouillon précédent ; un échec de recherche n’empêche pas d’appliquer un brouillon valide.

## Ambiances sonores

Dans la vue **Lecture** de l’application de bureau, cliquez sur le casque en haut à droite. Si vous écoutez en mode **Sans DSP**, cliquez sur **Activer le mode DSP**. Choisissez **Vinyle** pour le souffle et les craquements du sillon ou **Radio FM** pour les parasites et les variations de réception.

Réglez **Intensité** pendant l’écoute. À 0 %, l’effet devient silencieux. Choisissez **Aucune** pour le désactiver en conservant votre niveau. Phémios mémorise ces deux réglages sur cet appareil. L’ambiance suit le volume et les pauses.

Phémios renforce l’ambiance dans les passages denses et la rend plus discrète quand la musique se calme. Les craquements du vinyle se regroupent par moments, comme sur une zone plus usée du disque. En FM, les périodes de réception claire alternent avec des salves de parasites dont la durée et le volume varient. Certaines s’accompagnent d’un sifflement. L’ambiance continue d’évoluer d’une piste à l’autre.

Ces effets concernent les pistes de la bibliothèque lues en mode DSP local. Les fichiers restent intacts. Le CD physique, le PCM entier, le DoP, HQPlayer et les lecteurs réseau qui reçoivent le fichier original conservent leur propre sortie.

## Lecture gapless

Dans l’App desktop, les listes de lecture de bibliothèque préchargent la piste suivante et conservent une sortie audio continue sur les formats et sorties compatibles. Les pistes peuvent ainsi s’enchaîner sans silence ajouté, y compris en mode Sans DSP. Le gapless ne mélange pas deux morceaux : le fondu est un réglage distinct.

Un silence déjà présent dans un fichier reste audible. La continuité dépend aussi des formats, de la disponibilité des fichiers et de la sortie utilisée ; cette prise en charge ne vaut pas automatiquement pour la lecture DSD via DoP, dans le navigateur, les CD audio, HQPlayer ou chaque appareil réseau.

## Les commandes essentielles

Lecture/pause, précédent, suivant et Stop contrôlent la source active. Espace lance ou suspend la lecture hors des champs de saisie, fenêtres de dialogue et contrôles interactifs focalisés. Sur un bouton ou un lien focalisé, elle conserve l’action propre de ce contrôle. Un clic sur le haut-parleur coupe ou rétablit le son ; le volume reste réglable avant de jouer et son niveau est mémorisé.

Cliquez dans la forme d’onde pour déplacer la tête de lecture. Le trait sous la souris indique la cible. Le clic sur la durée alterne temps total et temps restant. Une radio n’offre pas de déplacement dans un morceau enregistré.

## Sortie et traitements

L’icône des réglages audio choisit la sortie, selon les périphériques reconnus. Un périphérique explicitement choisi est conservé lors d’un changement de transport si la nouvelle route annonce exactement la même identité matérielle. Les interfaces à plusieurs sorties peuvent recevoir la stéréo sur la première paire ; les autres sorties restent silencieuses. Sans DSP et DSP correspondent à des politiques distinctes ; la disponibilité du bit-perfect dépend du transport et du matériel. Un flux PCM distant ne devient pas bit-perfect par un simple choix d’étiquette.

Dans la vue Lecture de l’application desktop, l’icône de potentiomètre donne accès à la normalisation, aux graves, aux aigus et à la préamplification. Ces réglages s’appliquent à la lecture du catalogue en mode DSP. Les graves et les aigus modifient leurs zones de fréquences. Le préampli modifie le niveau global. La protection true peak, lorsqu’elle est activée, intervient sur les crêtes du signal obtenu. La sortie entière finale utilise un dither TPDF uniquement pour les échantillons dont la précision doit être réduite ; la sortie flottante et les valeurs exactement représentables restent inchangées.

Le fondu entre les pistes se règle en mode DSP. Mélanger deux morceaux transforme nécessairement leur signal. Les explications du moteur et les limites de sortie se trouvent chez [Aède](https://craft-and-code.github.io/aede/docs/fr/dsp/start.html). HQPlayer nécessite une installation distincte et un accès aux fichiers ; Phémios ne fournit pas HQPlayer.

Dans le panneau du lecteur, sélectionnez **DSP**, puis choisissez **Désactivée**, **Par piste** ou **Par album** pour la normalisation. Le panneau du potentiomètre utilise le même réglage. **Configurer HQPlayer** ouvre les Préférences pour établir la connexion avant de choisir cette sortie.

**PCM entier · DAC USB exclusif** transmet les échantillons entiers d’un FLAC ou WAV PCM mono/stéréo à leur fréquence et précision d’origine. Dans l’implémentation actuelle, une sortie USB compatible sous macOS est réservée au lecteur, avec un seul flux de sortie dédié et sans entrée audio. Les interfaces avec entrées et un flux de sortie plus large ne sont pas encore prises en charge par ce transport entier ; utilisez DSP ou Sans DSP. Ce chemin n’utilise ni DSP, ni normalisation, ni volume logiciel. Choisissez explicitement un DAC dans la liste ; Play reste indisponible tant qu’aucune sortie entière n’est sélectionnée. Les haut-parleurs intégrés et le Bluetooth conservent les modes Sans DSP et DSP. Le choix du mode ne constitue pas une qualification matérielle.

## Écouter le DSD sans conversion PCM

Dans l’App desktop mise à jour, choisissez **DSD via DoP · DAC compatible requis**, actualisez les sorties, puis sélectionnez explicitement votre DAC. Aède doit aussi être à jour et redémarré. Ce choix est local à cette exécution de Phémios ; il ne se synchronise pas vers le navigateur ou une autre machine.

Ce chemin transmet les bits originaux des DSF/DFF non compressés DSD64/128/256/512 mono ou stéréo. Le DAC doit reconnaître DoP et accepter la porteuse 176 400, 352 800, 705 600 ou 1 411 200 Hz. La barre du lecteur distingue la fréquence DSD de cette porteuse. Le volume se règle au DAC ; le bouton Silence utilise des trames DSD silencieuses. Le DSP, la normalisation et le fondu restent indisponibles. Les autres formats, niveaux ou canaux sont refusés : aucun passage silencieux en PCM ne suit un échec.

Les modes **Sans DSP** et **DSP** conservent leur écoute en PCM. Le navigateur, les CD/images CUE, les radios et podcasts n’empruntent pas cette sortie DoP. Une file DSD ouvre une sortie par piste ; l’absence de coupure entre pistes n’est pas qualifiée pour ce chemin. La compatibilité des pilotes et du matériel doit être vérifiée sur chaque système ; le choix du mode ne certifie pas le DAC.

## Récupérer les paroles

Les paroles déjà présentes dans les métadonnées ou les fichiers associés sont affichées lorsqu’elles sont reconnues. Sinon, leur récupération se demande explicitement ; elle ne démarre pas la lecture.

- **Pour une piste** : dans les actions de la piste, utilisez l’icône de paroles avec une flèche. L’info-bulle indique « Télécharger les paroles · LRCLIB, sans clé API ». Cette action nécessite un compte administrateur pour la source concernée.
- **Pour un album ou une liste** : utilisez l’action de téléchargement des paroles près des commandes de Pistes ou dans le volet Liste de lecture. Les indicateurs de chaque piste évoluent au fil du traitement ; l’action globale devient indisponible quand tout est déjà présent.
- **Pour toute la bibliothèque** : ouvrez **Paramètres → Aède**, sélectionnez la source si nécessaire, puis **Paroles**. Vous pouvez aussi cocher **Paroles** lors de [l’enrichissement](artists.md#recuperer-les-images-et-les-biographies).

LRCLIB ne demande pas de clé API. Les métadonnées du morceau servent à la recherche ; une absence de correspondance ne constitue pas une erreur de votre fichier. Aède conserve les paroles récupérées, notamment dans des fichiers associés `.lrc`, sans réécrire les tags du morceau. Les résultats peuvent être synchronisés ou sans temps : seuls les premiers suivent automatiquement la lecture. Les règles de récupération et de conservation sont décrites dans le [manuel Aède](https://craft-and-code.github.io/aede/docs/fr/index.html).

Si la durée est absente du catalogue, Aède la lit dans le fichier audio, puis utilise MusicBrainz pour l’édition ou l’enregistrement exact lorsque son identifiant est connu. Si LRCLIB propose plusieurs versions synchronisées compatibles, Phémios permet de choisir en comparant l’édition, la durée et l’instant de la première ligne. Si la durée reste inconnue, même une seule version demande confirmation. Après un téléchargement groupé, le choix reste disponible dans la fiche de la piste et dans la file de lecture.

## Paroles et vue Lecture

L’icône de vue Lecture ouvre les visuels, sans changer de page automatiquement au démarrage d’une piste. Choisissez un effet ; recliquer le désactive. Le contrôle des fréquences alterne les styles de barres et leur masquage. Les paroles ordinaires peuvent être affichées ou masquées ; les paroles flottantes ont leur propre présentation.

Les paroles synchronisées suivent les temps fournis. Les textes sans temps utilisent les flèches de navigation manuelle. Dans la file, l’icône indique la disponibilité et permet une récupération explicite. Le téléchargement global poursuit son travail quand le volet est fermé ; l’action Stop permet d’interrompre les soumissions suivantes.

## Lecteurs réseau

Dans **Sortie et mode de lecture → Lecteurs réseau**, choisissez un appareil dans le sélecteur commun : OpenHome, Cast, SlimProto, puis UPnP. Un compte administrateur et un moteur Aède à jour sont nécessaires. Saisissez l’IPv4 privée de la machine qui exécute Aède si elle ne peut pas être reprise de la connexion, puis recherchez les appareils. Préparez une liste de 1 à 64 pistes de la même bibliothèque et utilisez **Écouter sur le lecteur réseau**. Aède, embarqué ou distant, transmet directement les fichiers originaux.

Pour **Cast**, inspectez le certificat, vérifiez son empreinte sur votre réseau de confiance, puis cochez la validation. Cette confiance n’est pas enregistrée durablement. Pour **OpenHome et Cast**, le remplacement d’une lecture ou d’une liste existante nécessite une autorisation explicite.

Pour **SlimProto**, ouvrez **Ajouter un lecteur SlimProto**, renseignez l’IPv4 du lecteur et ajoutez-le au même sélecteur. Après le lancement, connectez Squeezelite au serveur indiqué, par exemple `squeezelite -s ADRESSE_AEDE:3483`. La connexion est attendue pendant une minute ; un lecteur déjà connecté à un autre serveur doit être reconfiguré volontairement. Son volume est conservé et peut être initialement muet.

**Arrêter le lecteur réseau** demande l’arrêt ; un arrêt non confirmé reste signalé. Ces profils sont expérimentaux : les commandes du bas restent locales et ne pilotent pas le volume, le fondu ou le DSP du lecteur réseau. Aucun historique d’écoute n’est déduit du transfert. La perte de connexion ou de session demande l’arrêt, sans garantir que le lecteur a vidé ses données en mémoire. [Détails des profils dans Aède](https://craft-and-code.github.io/aede/).

La lecture Speex conserve actuellement les trames codées de remplissage sans retrancher le délai initial et la fin ajoutés par l’encodeur ; les enchaînements exacts à l’échantillon ne sont pas qualifiés pour ce format.

La section CD Audio lit la couche CD-DA : PCM16 stéréo à 44,1 kHz. Elle ne lit pas la couche SACD/DSD physique. Un disque hybride peut exposer sa couche CD séparée si le lecteur la prend en charge. Les fichiers ISO SACD passent par la bibliothèque, avec pistes distinctes et téléchargements DFF originaux sur un moteur Aède compatible.

## Crossfeed avancé, convolution et retours DSP

Dans Lecture → Réglages DSP → **Égalisation et traitements avancés**, ouvrez **Crossfeed, convolution et protection**, puis **Crossfeed avancé pour casque**. Le crossfeed propose la coupure, l’atténuation du canal opposé, la compensation directe liée/manuelle et les profils léger/référence/fort. Une atténuation plus faible renforce le crossfeed ; choisir un profil règle le dosage traité à un. Un dosage nul est un bypass exact. Aède vérifie les réglages à la fréquence choisie pour l’aperçu.

Une IR chargée présente ses fréquences et longueurs originales/préparées, le silence conservé, le délai d’adaptation, une enveloppe conservant les extrema et la réponse fréquentielle préparée réelle. Le sélecteur WAV natif et l’import de profil complet portable restent disponibles. Dans l’éditeur avancé, retirer l’IR modifie seulement son brouillon. La protection expose le plafond, la réserve de vérification et la latence du limiteur. La borne affichée des filtres est volontairement conservatrice et peut nécessiter une atténuation. Appliquer admet les changements compatibles EQ/FIR/crossfeed avec une transition préparée en direct. La normalisation, la politique du limiteur et les réglages de sortie exigent un arrêt puis une réouverture. Les réglages non modifiés conservent leur valeur courante ; l’éditeur ne restaure pas une ancienne tonalité depuis son profil de départ.

Pendant la lecture PCM, l’observateur commun montre le RMS d’entrée/sortie produit, les crêtes échantillon/true peak accumulées, le gain local de source et le volume appliqués, la marge préventive, la réduction du limiteur et les compteurs logiciels de quantum/traîne/latence. Le RMS utilise une fenêtre exponentielle de 100 ms. Le PCM produit peut précéder l’écoute selon les tampons ; la latence du système/DAC n’est pas mesurée. Le gain d’une source unique est omis pendant un fondu entre plusieurs voix. La pause, les changements de transport/compte/piste et les sorties en bits originaux retirent les observations affichées. Les rapports d’analyse source restent inchangés.

## Réglages partagés et intégrité

L’éditeur de profil expose la cible LUFS, la fréquence de sortie, la qualité du rééchantillonnage et le tampon de 100 à 4 000 ms de la version actuelle d’Aède. Les valeurs par défaut sont −18 LUFS, la fréquence automatique, la qualité standard et une capacité de 500 ms. Les réglages de sortie prennent effet à la réouverture. Un tampon accru absorbe davantage de retards de traitement et augmente l’attente au démarrage et pour les contrôles en direct. Une fréquence indisponible est refusée explicitement. Les Xruns récupérables du pilote n’arrêtent plus définitivement le décodeur.

Le panneau partagé distingue structure/CRC/MD5 du PCM original, SHA-256 du f64le reçu avant DSP local et compteurs du tampon/pilote. La vérification du transport exige une fin complète à époque et nombre de trames identiques. Un déplacement abandonne l’empreinte précédente. Les anciens moteurs sans empreinte restent non vérifiés ; une cible LUFS personnalisée ou un tampon étendu exigent une confirmation du moteur. La source résout la normalisation avant plafonnement ; le client n’annule pas une marge précédente et ne normalise pas une seconde fois. Sans mesure source, le niveau reste inchangé selon la politique existante. Aucun périmètre ne certifie le DAC ; la représentation négociée avec le périphérique peut réduire la précision à la sortie finale.

Le crossfeed est destiné à l’écoute au casque et reste désactivé par défaut. Brancher un casque ne l’active pas. Chargez le profil courant, ouvrez la section crossfeed, choisissez Léger/Référence/Fort ou des réglages personnels, appliquez puis relancez la lecture.

Dans **Pochette et détails**, l’année ouvre les albums de cette année et les labels ouvrent leur fiche. La pochette et les niveaux s’adaptent à l’espace disponible après le retour du plein écran. La rotation suit directement la souris ; le léger zoom sonore reste lissé.

Dans la fiche Piste, les flèches gauche/droite sans modificateur ouvrent la piste précédente/suivante de l’album sans modifier la lecture. Elles ne prennent pas la main sur les champs, contrôles ayant le focus ou boîtes de dialogue ; aucune boucle n’est faite entre la première et la dernière piste.

### Calcul du niveau album avant lecture

Dans Préférences → Lecture, « Calculer le niveau album manquant avant lecture » est désactivé par défaut et synchronisé avec le compte. En mode DSP avec normalisation album, les mesures FlacCompagnon actuelles, les tags d’album et le cache Aède sont réutilisés. Si aucune mesure valide n’est disponible, le niveau décodé reste inchangé et aucun nouveau calcul complet ne retarde le démarrage. Activer cette option autorise Aède à mesurer tout l’album avant de lire si nécessaire. Elle concerne les prochaines préparations, pas le PCM entier, DoP, HQPlayer ou les CD locaux. Les vérifications de sources et l’ouverture du périphérique restent nécessaires. Un ancien serveur sans réutilisation complète conserve sa route de lecture disponible sans déclencher implicitement un calcul. Le calcul explicitement activé est refusé avec un message clair si le serveur ne sait pas le réaliser.

## Édition préférée d’un album

Lorsqu’Aède connaît plusieurs éditions locales du même groupe d’éditions, la fiche Album propose « Édition à lire par défaut ». Ce choix est enregistré pour le compte connecté. Il ne change pas la lecture en cours et concerne les prochains lancements implicites de l’album. « Édition affichée — sans préférence » rétablit le comportement initial. Les pistes ou CD précis, la file sauvegardée, les collections, les M3U et les copies gardent leurs éditions explicites. Un moteur/une App plus anciens ne proposent pas ce nouveau contrat.

## Partager une écoute

Le bouton Partager prépare une carte PNG et le texte titre/artiste/album. Télécharger l’image l’enregistre dans les Téléchargements avec un nom disponible. X ouvre un message prérempli ; Facebook et TikTok copient le texte et ouvrent le navigateur, où vous pouvez joindre la carte et publier vous-même. Préférences → Réseaux sociaux permet d’ouvrir les comptes du navigateur : Phémios ne conserve aucun mot de passe et ne publie rien automatiquement.

Dans Réglages DSP, Réinitialiser les réglages globaux rétablit le profil par défaut et l’enchaînement ; les corrections enregistrées pour les albums restent conservées. Le point DSP indique une correction d’album enregistrée.

Lecteurs externes peut copier aussi les fichiers associés (pochettes, livrets, rapports) via l’option dédiée ; l’aperçu les liste avant copie. L’iPod conserve sa synchronisation musicale dédiée. L’action dossier ouvre la destination dans le gestionnaire de fichiers du système. Préférences → Aède demande Album, Artiste ou les deux avant une génération M3U ; les fichiers sont créés dans la CDthèque de l’Aède sélectionné, y compris sur le serveur distant. Les anciens M3U d’autres dossiers sont conservés.

## DVD vidéo

Dans **CD, DVD et Blu-ray**, choisissez **DVD vidéo**, puis **Lire un DVD**, **Ouvrir une ISO** ou **Ouvrir VIDEO_TS**. Un DVD monté unique est détecté directement ; sinon, sélectionnez son volume dans la fenêtre système. Les menus interactifs apparaissent dans une fenêtre vidéo de Phémios. Les commandes de la vue et du bandeau permettent de choisir le titre, le chapitre, la piste audio ou les sous-titres. Cliquez dans le menu vidéo ou utilisez les flèches et Valider.

Java n’est pas nécessaire. Le runtime DVD est préparé avec les builds macOS ; la préparation des builds Windows/Linux nécessite les bibliothèques/plugins VLC 3.0.24 correspondants et un compilateur C, et Linux une fenêtre X11/XWayland. Les protections de certains disques peuvent empêcher leur lecture.

L’audio DVD conserve la fréquence, la précision décodée et les canaux de la source dans un transport PCM64 et le DSP partagé 64 bits. La vue indique la fréquence et le nombre de canaux réels. Une sortie incompatible est refusée. Les CD utilisent aussi ce DSP à leur format natif stéréo 16 bits/44,1 kHz ; la normalisation par piste/album reste indisponible sans mesure. La conversion finale suit le format de la sortie sélectionnée. Elle ne prend pas en charge le mode bit-perfect ou DoP ; ces modes restent disponibles pour les sources originales compatibles. Lancer une autre source met le DVD en pause. Fermer la fenêtre vidéo arrête sa lecture.

## Blu-ray vidéo

Dans **CD, DVD et Blu-ray**, choisissez **Blu-ray**, puis **Ouvrir un dossier Blu-ray**. Sélectionnez le dossier d’un disque déjà déchiffré : celui qui contient `BDMV`. Pour une image ISO, montez-la d’abord, puis choisissez le dossier qu’elle contient. Le programme le plus long s’ouvre dans une fenêtre vidéo de Phémios ; la vue et le bandeau permettent de choisir un autre programme, un chapitre, la piste audio et les sous-titres. Le disque n’est pas ajouté à la bibliothèque et n’est jamais modifié.

Phémios ne déchiffre pas les disques et n’affiche pas leurs menus. Un programme composé de plusieurs fichiers peut s’interrompre environ une demi-seconde entre deux d’entre eux.
