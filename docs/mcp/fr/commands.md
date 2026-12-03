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

La source et le compte sélectionnés renvoient les références exactes non qualifiées avec les titres et détails. Réutilisez une `reference` pour lire ou annoter l’élément dans le même compte et la même source ; ne la reconstruisez pas à partir du titre ou d’un chemin. Les catégories sont `artists`, `albums`, `tracks`, `collections`, `works`, `recordings` et `release_groups`, selon les capacités d’Aède. Les collections donnent leur `id`. Suivez `next_offset` jusqu’à null : chaque page contient au plus 50 résultats et peut être raccourcie pour respecter la taille maximale de réponse.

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
