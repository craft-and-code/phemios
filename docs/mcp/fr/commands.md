# Commandes et exemples

Les exemples suivants sont des paramètres d’outils MCP. Les références, épisodes et récepteurs doivent provenir de votre propre bibliothèque ou des résultats de découverte ; les exemples ne désignent aucun appareil réel.

## Inspecter et lire

Le statut expose `account_changing` pendant un changement de compte. Tant que le compte courant reste admis, le statut et les capacités de l’application sont consultables sans prolonger le délai d’inactivité ; les autres commandes sont refusées jusqu’à la fin de la transition. Après déconnexion, l’authentification habituelle reste nécessaire.

Avec `phemios_control` :

```json
{ "action": "status" }
```

```json
{ "action": "play", "query": "Nom exact de l’album" }
```

Une recherche d’album doit avoir exactement un résultat visible. `next`/`previous` refusent les podcasts et radios seuls sans navigation en file, ainsi que les vidéos seules arrivées à leur borne, au lieu de confirmer une action sans effet. Les vidéos en file gardent la navigation ordinaire de la liste. `pause`, `resume`, `next`, `previous` et `stop` utilisent le transport de Phémios. Les commandes suivantes utilisent `phemios_application`.

## Rechercher efficacement dans la bibliothèque

```json
{ "command": { "type": "search", "kind": "albums", "query": "Example", "offset": 0, "limit": 20 } }
```

La source et le compte sélectionnés renvoient les références exactes non qualifiées avec les titres et détails. Réutilisez une `reference` pour lire ou annoter l’élément dans le même compte et la même source ; ne la reconstruisez pas à partir du titre ou d’un chemin. Les catégories sont `artists`, `albums`, `tracks`, `collections`, `works`, `recordings` et `release_groups`, selon les capacités d’Aède. Les collections donnent aussi leur `id` et la `route` à passer à `navigate`. Ouvrez cette route depuis la source qui a fourni le résultat. Leurs références `collection:…` servent à lancer la lecture avec `phemios_control`, à les ajouter à la file avec `queue/append` ou à les ajouter aux favoris avec `annotation` et `loved`. Ces actions reprennent la sélection et les droits du compte actif. Suivez `next_offset` jusqu’à null : chaque page contient au plus 50 résultats et peut être raccourcie pour respecter la taille maximale de réponse.

Une recherche suivie de l’action souhaitée évite les appels successifs d’aide CLI et d’inspection du catalogue. Elle ne modifie pas les filtres affichés et ne lance ni lecture ni enrichissement externe. Après une mise à jour du compagnon, reconnectez le client assistant s’il expose encore l’ancien schéma des outils.

Le statut radio utilise son propre temps d’écoute, volume et diagnostic, sans durée finie. Les horloges podcast/vidéo sont en millisecondes. Pause interrompt aussi les radios/podcasts en cours de connexion. MTV utilise ses commandes dédiées ci-dessous ; le transport générique le refuse plutôt que de modifier un album conservé en mémoire.

## Navigation et filtres

```json
{ "command": { "type": "capabilities" } }
```

```json
{ "command": { "type": "navigate", "route": "#/albums" } }
```

```json
{
  "command": {
    "type": "filters",
    "values": { "query": "Metallica", "display": "grid", "recent": false }
  }
}
```

Les vues avec filtres acceptent la recherche, le genre, une année et les ajouts récents. L’année `0` rétablit toute la plage. Les présentations sont `grid`, `list`, `cover-flow` selon la vue. Le tri accepte `title`, ou `date` dans Albums ; `reverse` inverse le sens. Une option incompatible avec la vue reste une erreur. Les valeurs vides de `display` ou `sort` sont refusées avant toute modification ; une recherche ou un genre vide peut en revanche effacer ce filtre.

## File, volume et position

```json
{ "command": { "type": "queue", "operation": "list", "offset": 0, "limit": 20 } }
```

```json
{ "command": { "type": "queue", "operation": "append", "reference": "release:reference-exacte" } }
```

Les opérations `play` et `remove` prennent l’identifiant `occurrence` renvoyé par la liste, afin de distinguer deux occurrences du même titre. `clear` vide la file via le même contrôle que l’App. Les pages bornées donnent `next_offset` pour continuer.

```json
{ "command": { "type": "volume", "value": 0.35 } }
```

```json
{ "command": { "type": "seek", "position_ms": 90000 } }
```

Le volume va de 0 à 1 ; les positions sont en millisecondes. Les radios en direct ne permettent pas de déplacement temporel. Les vidéos/podcasts doivent être prêts avec une durée positive connue ; une position hors durée est refusée au lieu d’être ajustée ou ignorée silencieusement.

## Favoris, étoiles, notes et préférences

```json
{ "command": { "type": "annotation", "reference": "release:reference-exacte", "loved": true } }
```

Le même outil accepte `rating` de 1 à 5, `note` et `tags`. `clear_rating` et `clear_note` retirent ces valeurs explicitement. Seuls les champs demandés changent ; l’interface reçoit la réponse confirmée d’Aède, dans le compte sélectionné.

```json
{ "command": { "type": "preference", "key": "appearance" } }
```

Sans `value`, la commande lit la préférence courante. Avec `value`, elle valide et enregistre la valeur complète du réglage choisi. Les clés autorisées couvrent l’apparence, la navigation, l’Accueil, les raccourcis, l’audio et certains affichages ; aucune clé secrète n’est acceptée.

```json
{ "command": { "type": "preference", "key": "duration", "value": true } }
```

## Éditeur de tags des fichiers

Connectez Phémios avec un **compte administrateur** de la source choisie. Cette règle couvre la consultation, les images intégrées et les brouillons. Les étiquettes personnelles de la commande `annotation` appartiennent au compte. Elles sont distinctes des métadonnées des fichiers.

```json
{ "command": { "type": "file_tags", "operation": "add", "references": ["track:reference-exacte"] } }
```

```json
{
  "command": {
    "type": "file_tags",
    "operation": "stage",
    "edits": [
      { "reference": "track:reference-exacte", "field": "genre", "values": ["Rock", "Metal"] }
    ]
  }
}
```

Un tableau `values: []` prépare la suppression du champ. L’éditeur partage ses brouillons avec la fenêtre Phémios et les rattache au compte et à la source. Utilisez les références exactes renvoyées. Les actions portent sur les fichiers du catalogue, y compris les vidéos adjacentes aux albums quand Aède reconnaît leur format.

- **`add`, `import`**. `add` reçoit des `references` de pistes ou de vidéos. `import` reçoit la `reference` d’un album, d’un artiste ou d’un label et reprend la sélection originale du catalogue, avec les vidéos adjacentes. `include_excluded` prend un booléen `enabled` pour régler l’inclusion des exclusions lors de l’import.
- **`status`, `list`, `fields`**. `status` donne l’état du brouillon et de la validation. `list` fournit les fichiers et leur sélection avec `offset` et `limit`. Une ligne longue revient avec `compact: true`. `fields` prend sa `reference` et, en option, un `field` exact. Avec le champ, suivez `next_offset` et assemblez les fragments dans l’ordre `version`, `index`, `part`.
- **`select`, `remove`, `reorder`, `number`, `play`**. `select` reçoit les `references` sélectionnées, ou `[]` pour vider la sélection. `remove` retire les références de l’éditeur. `reorder` reçoit toutes les références dans l’ordre souhaité. `number` numérote les fichiers sélectionnés à partir de `first` (1 par défaut). `play` déclenche le même contrôle lecture/pause/reprise que la pochette du fichier identifié par `reference`.
- **`stage`, `restore`, `discard`, `verify`**. `stage` prépare les changements listés dans `edits`. `restore` rétablit un `field` pour une `reference`. `discard` annule tous les changements des `references` indiquées. `verify` relit les fichiers sélectionnés.
- **`pictures`, `picture`**. `pictures` inventorie les images intégrées d’une piste (`reference`) ou d’un groupe de pistes (`references`). Il fournit le type d’image (`role`), le format, la taille et la `reference` de la piste qui contient la variante. `picture` reprend cette `reference`, l’`id` et le `role`, puis renvoie les octets originaux en hexadécimal dans `encoded`. Commencez à `offset: 0` et suivez `next_offset` jusqu’à `null`. `offset` est ici un nombre d’octets. Une nouvelle image commencée à zéro remplace le transfert précédent.
- **`musicbrainz`, `analyze`**. `musicbrainz` prend l’`id` exact d’une édition et prépare des propositions pour les pistes sélectionnées. `analyze` reçoit la `reference` d’un fichier pour l’identifier par le son. Consultez `recordings`, choisissez un `id` avec `choose_recording`, puis consultez `editions`. `more_editions` charge la suite du fournisseur. Utilisez `choose_edition` avec son `id`, `positions` et `choose_position` avec la `position` renvoyée si nécessaire, puis `propose` pour appliquer la proposition au brouillon. Les mêmes fonctions et prérequis fournisseur s’appliquent que dans Phémios.
- **`review`, `cancel_review`**. `review` ouvre l’éditeur dans Phémios, relit les fichiers et prépare la comparaison originale/proposée. `cancel_review` ferme cette comparaison et conserve les brouillons.

Les opérations longues comme `verify`, `analyze` et `review` démarrent en arrière-plan. Relisez `status` pour suivre `busy`, `error` et `review_open`. Une réponse `accepted` confirme le démarrage.

```json
{ "command": { "type": "file_tags", "operation": "review" } }
```

**Chaque lot est confirmé dans Phémios.** Avec le compte administrateur principal, la confirmation suffit. Pour tout autre administrateur, Phémios demande le mot de passe du principal pour chaque lot, et Aède le vérifie à l’écriture. Saisissez-le uniquement dans la fenêtre de validation de l’application. La commande MCP ne reçoit ni mot de passe, ni confirmation, et ne déclenche aucune écriture de fichier. La consultation des images intégrées est en lecture seule.

## Ambiances

Ouvrez `#/moods` avec `navigate`, puis utilisez le type `moods`. `list` renvoie les identifiants, critères, couleurs et nombres de titres, y compris pour les ambiances vides. `show_empty` affiche celles-ci dans Phémios.

- `open` prend un `id` et un `offset` de page (0, 50, 100…). `tracks` lit les titres de la page ouverte avec leurs motifs de classement. Quand `next_offset` atteint la page suivante, ouvrez d’abord cette page avec `open`. `play` lance l’ambiance ouverte.
- `set` crée une ambiance avec `name` et des critères `tags` et/ou `genres`. Avec un `id` existant, les champs omis sont conservés.
- `set_colour` prend un `id` et une `colour` au format `#RRGGBB` ou `null` pour rétablir la couleur par défaut. Cela fonctionne aussi pour les ambiances de tempo et de spectre, dont les critères acoustiques sont fixes.
- `status` donne la couverture audio et l’état de l’extraction. Sur une source compatible, les administrateurs peuvent utiliser `extract`, `stop_extraction` et `retry_tracking`.

```json
{ "command": { "type": "moods", "operation": "list", "offset": 0, "limit": 20 } }
```

## Diaporama et pochette originale

Ouvrez une fiche artiste ou album avec `navigate`, par exemple `#/artist/artist%3Areference-exacte` ou `#/album/release%3Areference-exacte`. Encodez le segment de référence pour l’URL. Une référence de recherche sans préfixe de source est ouverte dans la source sélectionnée. `open_artwork` ouvre le diaporama du dossier artiste ou la pochette de la fiche album. Le fichier original fournit les dimensions, le format et le poids dans `original_details` après son chargement.

```json
{ "command": { "type": "open_artwork" } }
```

```json
{ "command": { "type": "image_viewer", "operation": "status" } }
```

La visionneuse accepte aussi `select` avec `image` à partir de 1, `previous`, `next`, `play`, `pause` et `close`. `capabilities` indique les contrôleurs disponibles dans la vue courante. Sur la fiche artiste, cliquer sur un album permet d’accéder à sa propre pochette. Pour récupérer les octets d’une image incorporée à une piste, utilisez `file_tags/picture`.

## Radios, podcasts et MTV

```json
{ "command": { "type": "radio", "operation": "search", "query": "Jazz", "offset": 0, "limit": 20 } }
```

Choisissez ensuite un UUID exact renvoyé par cette recherche et utilisez `operation: "play"` avec `uuid`. Les commandes `pause`, `resume`, `stop` réutilisent le lecteur radio.

```json
{ "command": { "type": "podcast", "operation": "subscriptions" } }
```

`episodes` prend une adresse `feed`, avec `offset` et `limit`. `play` prend ce même flux et un identifiant `episode`, ou son premier épisode lorsque l’identifiant est omis. Les flux restent soumis aux validations ordinaires de Phémios.

```json
{ "command": { "type": "mtv", "operation": "catalogue" } }
```

`select` accepte un `channel` et/ou une `year` issus du catalogue ; `year: 0` retire le filtre d’année. `play`, `pause` et `stop` gardent le lecteur existant. `volume` prend `value` entre 0 et 1 ; `seek` prend `position_ms` après confirmation d’un clip courant. Lancer un média passe par l’arbitrage habituel pour éviter la superposition des sons.

## AirPlay et Chromecast

```json
{ "command": { "type": "television", "operation": "discover", "protocol": "chromecast" } }
```

Pour Chromecast, `inspect` prend le `device` exact découvert. Vérifiez le récepteur, puis `start` reprend ce même appareil avec `recognized: true`. `replace: true` remplace explicitement une lecture existante ; il ne doit pas être ajouté sans votre accord.

Pour AirPlay, `start` accepte `content: "audio"` ou `"video"`. L’option `replace` est réservée à Chromecast et refusée pour AirPlay. Découvrez les récepteurs AirPlay, puis sélectionnez et associez-en un dans Phémios avant `start` ; le MCP n’ouvre pas le sélecteur macOS et ne saisit pas le code d’association. Le mode vidéo partage la fenêtre Lecture dédiée ; la navigation principale reste indépendante. `status` consulte le partage et `stop` l’arrête. Les permissions macOS et l’acceptation matérielle restent celles de Phémios.

## Fonctions disponibles dans l’application

Phémios gère aussi la création et l’édition des collections, la liste À écouter plus tard, les favoris radio, l’ajout et le retrait des abonnements aux podcasts et les commandes de sélection ou d’éjection d’un CD ou d’un DVD. Ces opérations passent actuellement par l’interface de Phémios. Les abonnements aux podcasts existants sont consultables via MCP avec `podcast/subscriptions`.
