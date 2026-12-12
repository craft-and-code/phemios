# Installer et connecter

## Préparer les deux applications

Utilisez des sources compatibles d’Aède et de Phémios. Le compagnon doit exposer cinq outils, dont `phemios_application`. Une nouvelle version du relais nécessite une recompilation native de Phémios ; la seule compilation de son interface ne suffit pas.

En développement, gardez les dépôts `aede` et `phemios` côte à côte. `npm run tauri dev` utilise le contrat MCP du dépôt Aède voisin. Configurez l’assistant avec le compagnon compilé depuis ce même dépôt.

Compilez le compagnon depuis Aède :

```sh
cargo build --release -p aede-mcp --locked
```

## Configurer l’assistant

Dans votre client MCP, ajoutez un serveur stdio qui lance le véritable exécutable `aede-mcp`. Adaptez les chemins absolus à votre installation :

```json
{
  "command": "/chemin/vers/aede-mcp",
  "env": {
    "AEDE_MCP_CLI": "/chemin/vers/aede",
    "AEDE_MCP_DATA": "/chemin/vers/donnees-du-moteur-integre",
    "AEDE_MCP_PHEMIOS": "/chemin/vers/donnees-du-moteur-integre/phemios-player.json"
  }
}
```

Sur macOS, le dossier géré est normalement `~/Library/Application Support/fr.craftandcode.phemios/local-engine/engine`. Développez `~` dans la configuration : ces variables exigent des chemins absolus. Le fichier `phemios-player.json` est publié automatiquement par Phémios ; ne le créez pas et ne copiez pas son jeton dans la conversation.

## Claude et autres clients MCP

Le serveur utilise le protocole MCP standard sur **stdio** ; il ne dépend pas de Codex ni du modèle choisi. Un client local doit savoir démarrer un exécutable, transmettre ses variables d’environnement et appeler les outils MCP. Les confirmations, règles d’entreprise et délais restent ceux du client. Un même jeu d’outils ne garantit pas des décisions identiques entre modèles.

Pour **Claude Desktop**, placez l’entrée dans le fichier de configuration MCP du client sous `mcpServers` :

```json
{
  "mcpServers": {
    "aede": {
      "command": "/chemin/vers/aede-mcp",
      "env": {
        "AEDE_MCP_CLI": "/chemin/vers/aede",
        "AEDE_MCP_DATA": "/chemin/vers/donnees-du-moteur-integre",
        "AEDE_MCP_PHEMIOS": "/chemin/vers/donnees-du-moteur-integre/phemios-player.json"
      }
    }
  }
}
```

Pour **Claude Code**, en adaptant les chemins :

```sh
claude mcp add --scope user --env AEDE_MCP_CLI=/chemin/vers/aede AEDE_MCP_DATA=/chemin/vers/donnees-du-moteur-integre AEDE_MCP_PHEMIOS=/chemin/vers/donnees-du-moteur-integre/phemios-player.json --transport stdio aede -- /chemin/vers/aede-mcp
claude mcp get aede
```

Mettez chaque argument entre guillemets si son chemin contient des espaces. Redémarrez ou reconnectez le serveur dans le client. Phémios doit être ouvert avec le compte souhaité connecté pour son relais ; Aède seul peut fonctionner sans Phémios.

Un connecteur Web acceptant seulement une **URL MCP distante** ne peut pas lancer directement cet exécutable local. Le profil `AEDE_MCP_URL` désigne le serveur HTTP **Aède en amont** : le compagnon reste en stdio, cette adresse n’est pas une URL MCP à coller dans un connecteur distant.

Les tests de protocole couvrent les révisions `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25` et les requêtes à métadonnées `2026-07-28`, avec découverte et appel d’outils. Ce sont des tests d’interopérabilité du serveur ; ils ne constituent pas une validation de toutes les versions réelles de Claude ou d’autres clients.

Références : [serveurs locaux MCP](https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers), [configuration Claude Code](https://code.claude.com/docs/en/mcp).

## Se connecter dans Phémios

Dans Accueil, la fenêtre **Connexion** s’ouvre directement lorsqu’aucun compte n’est connecté. **Annuler** reste désactivé dans ce cas. Une fois connecté, **Local** ou **Serveur** apparaît sous le nom du compte dans **Mon espace**. L’icône **Se déconnecter**, en haut à droite du widget, retire la session puis rouvre la connexion pour choisir un autre compte.

En l’absence de session, le widget du profil reste accessible même si sa disposition enregistrée le masquait. Dans **Préférences → Bibliothèques**, **Se connecter à Aède local** ouvre aussi le dialogue lorsque le compte a déjà été personnalisé ; le moteur démarre avec l’authentification par mot de passe.

Ouvrez la bibliothèque souhaitée et connectez un compte autorisé à lire. Redémarrez ensuite le serveur MCP dans votre assistant. Demandez l’état du lecteur et les capacités de l’App avant de lui confier des modifications.

## Déconnexion automatique

Préférences → Comptes propose le délai d’inactivité de cet appareil : jamais, 5, 15, 30, 60 ou 120 minutes, avec 30 minutes par défaut. Une lecture en cours empêche cette déconnexion. Les lectures de fond ne comptent pas comme une activité utilisateur ; les sessions restent soumises à l’expiration absolue et aux révocations imposées par Aède.

## En cas d’erreur

Un compte verrouillé, une ancienne App, un descripteur absent ou un catalogue différent produisent une erreur ; aucun second lecteur n’est lancé. Après recompilation, vérifiez que les exécutables configurés sont bien ceux que vous avez construits, puis reconnectez MCP. Un délai expiré signifie que la fin de l’action est inconnue : consultez son état avant de la répéter.

Le relais reste sur l’ordinateur et n’expose ni serveur public, ni commande système, ni accès HTTP ou IPC arbitraire. Le client assistant peut transmettre les résultats au modèle configuré selon ses propres réglages.
