# Les histoires et les liens

Une page d’artiste réunit sa biographie, sa discographie et les albums auxquels il a participé lorsque les crédits existent. Depuis un album ou une piste, cliquez sur un nom, un pays, un genre ou un label pour poursuivre l’exploration.

## Suivre une contribution

Les crédits décrivent les rôles effectivement présents dans le catalogue. Un guitariste invité n’est pas nécessairement un membre du groupe. Relations représente des collaborations et peut mener vers un artiste ou un album. Tournez le graphe pour explorer les voisins ; un lien ne constitue pas une preuve d’appartenance.

Une discographie vide peut refléter l’absence de crédits, de métadonnées externes ou d’albums disponibles. Enrichir ne remplace jamais les informations locales de vos fichiers.

## Lire une biographie

Lire plus ouvre le texte long disponible, avec un sommaire pour les articles à plusieurs sections. La flèche en bas permet de remonter. L’icône de téléchargement près du titre exporte le texte conservé avec sa source, sa révision et sa licence.

Le cœur placé à gauche du téléchargement enregistre la biographie complète dans les copies privées du compte actif. Retrouvez-la dans **Encyclopédie → Articles enregistrés**, en choisissant la même édition FR/EN. Une révision déjà conservée est signalée et ne peut pas être enregistrée deux fois ; une nouvelle révision peut la remplacer. Sans compte autorisé, l’action est désactivée. Ces biographies sont incluses dans la même sauvegarde du compte que les autres articles enregistrés.

Les articles Wikipédia sont des extractions : certains tableaux, images et références peuvent manquer. Le lien original permet de consulter la page complète. Les articles déjà récupérés sont conservés dans un cache de lecture ; un changement de révision peut nécessiter une nouvelle récupération.

Les ressources de la rubrique « Liens externes » conservent leurs adresses cliquables, également dans les copies enregistrées et le texte téléchargé. Pour une ancienne copie enregistrée sans liens, actualisez l’article puis enregistrez-le à nouveau.

## Récupérer les images et les biographies

Après avoir scanné vos dossiers, lancez l’enrichissement pour compléter les pochettes, portraits, bannières, logos, fonds et biographies disponibles.

1. Ouvrez **Paramètres → Sources externes**. Pour lancer une tâche, utilisez un compte administrateur de la bibliothèque concernée ; le moteur local dispose de sa propre session.
2. Pour les bannières et arrière-plans, renseignez votre clé **Fanart.tv**, puis cliquez sur **Enregistrer les clés communes**. MusicBrainz, Cover Art Archive, Wikipédia, Wikidata et les passes Discogs utilisées ne demandent pas de clé dans cette interface. La clé AcoustID concerne l’identification, pas les bannières.
3. Dans **Enrichir la bibliothèque**, choisissez **Local**, **Serveur**, ou les deux si ces sources sont présentes et administrables.
4. Cochez **Pochettes**, **Biographies** et, avec sa clé configurée, **Fanart.tv · bannières et arrière-plans**. **Discogs · biographies des labels** complète les labels ; **Paroles** peut être demandé dans le même lot.
5. Cliquez sur **Lancer l’enrichissement**. Suivez la tâche affichée et attendez son résultat. MusicBrainz identifie d’abord artistes et albums, puis les fournisseurs sélectionnés complètent les informations.
6. Synchronisez le catalogue de la source concernée si nécessaire, puis rouvrez une page artiste ou album pour consulter les informations récupérées.

Une connexion Internet est nécessaire à la récupération. Les correspondances incertaines peuvent être validées dans Phémios, dans la section **Correspondances MusicBrainz** ci-dessus. Aucun fournisseur ne garantit une image pour chaque artiste ou chaque album : une tâche terminée peut laisser des images absentes. Phémios réutilise ensuite les images en cache ; consulter une page ne relance pas tout l’enrichissement.

Le bouton **Arrêter l’enrichissement** annule les tâches d’enrichissement actives sur les sources concernées ; il est désactivé au repos. Les données déjà enregistrées restent disponibles. Attendez la confirmation d’annulation avant de relancer.

## Valider une correspondance MusicBrainz

Dans **Paramètres → Sources externes → Correspondances MusicBrainz**, un administrateur peut traiter les propositions stockées par l’enrichissement. Les bibliothèques locale et serveur disposent chacune de leur liste. Ouvrir cette liste ne contacte pas MusicBrainz.

- Comparez le nom du catalogue avec les indices proposés : type, région, pays, dates et précision éventuelle. Le score représente une correspondance de recherche, pas une certitude. **Vérifier sur MusicBrainz** ouvre la fiche originale.
- **Valider** enregistre votre décision ; **Refuser** empêche cette proposition d’être utilisée. **Afficher aussi les correspondances déjà traitées** permet de les retrouver et d’**Annuler la décision**.
- Pour un artiste, **Valider et récupérer la biographie** valide puis lance une tâche dédiée à cet artiste. Si la correspondance est déjà validée, utilisez **Récupérer la biographie**. Suivez la tâche dans la section d’enrichissement ; son bouton d’arrêt reste disponible après une navigation.

Une biographie nécessite un lien Wikidata fourni par MusicBrainz. Aède complète les liens détaillés de l’identité validée avant de récupérer l’article Wikipédia dans la langue choisie, avec l’anglais en secours. L’absence de lien ou d’article reste possible. Trouver un nom dans l’Encyclopédie ne constitue pas une validation. Picard est une possibilité, pas une obligation.

Les décisions concernent le catalogue commun et ne changent jamais les fichiers ou leurs tags. Une proposition modifiée entre l’affichage et le clic doit être actualisée avant validation. Si le lancement de la biographie échoue, la décision déjà enregistrée est conservée. Une mise à jour et un redémarrage d’Aède sont nécessaires si le serveur n’expose pas encore cette fonction.

Les albums manquants sont des suggestions de discographie, pas des fichiers que vous pouvez lire. Leur affichage est configurable ; la croix masque une suggestion, que vous pourrez retrouver dans les suggestions masquées. [Aède](https://craft-and-code.github.io/aede/docs/fr/index.html) documente les fournisseurs, la provenance et l’identification.

Dans **Participations**, ouvrez **Pistes concernées** sous un album pour afficher les pistes où cet artiste possède un crédit explicite. Chaque piste ouvre sa fiche ; la lecture de l’album reste inchangée. Sans crédit par piste, aucune participation n’est inventée. Cette fonction nécessite le moteur et le client à jour.

La section **Concerts** regroupe les éditions de l’artiste classées Live par Aède, d’après les tags de type de publication ou les métadonnées fiables déjà conservées. Elle concerne les enregistrements en public, pas les dates d’évènements. Un hommage à un groupe ne crée pas un crédit de participation pour ce groupe.

La fiche d’un groupe indique **Actif**, **Inactif** ou **Activité inconnue**, selon les informations MusicBrainz déjà récupérées par Aède. Ce statut n’est pas déduit de la date de son dernier album. L’infobulle donne la date de récupération lorsqu’elle est connue. Après mise à jour du moteur, synchronisez la bibliothèque pour compléter les anciennes données du client.

La fiche Artiste regroupe le statut, le pays, le type, les dates connues et le site Internet dans une carte à droite de la biographie, ou dessous si la fenêtre est étroite. Le globe indique le pays sans proposer de sélection. Pour une personne, les dates sont « Naissance » et « Décès » ; pour un groupe, « Formation » et « Séparation ». Les informations viennent des données MusicBrainz déjà conservées par Aède : mettez le moteur à jour puis rechargez le catalogue si elles manquent. Dans Préférences → Bibliothèques, choisissez les pastilles de types de publication ou des sections séparées. Ce choix ne télécharge aucune discographie.
