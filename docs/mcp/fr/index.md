# Votre assistant, votre lecteur

Le MCP permet à un assistant compatible de consulter Aède et de commander l’App Phémios ouverte sur votre ordinateur. Le compagnon `aede-mcp` appartient au projet Aède ; Phémios fournit le relais vers ses propres contrôleurs.

## Deux chemins complémentaires

`aede_command`, `aede_job` et `aede_stop` donnent accès à la CLI Aède configurée et à ses tâches. Le chemin CLI fonctionne comme un opérateur local : il ne devient pas automatiquement le compte affiché dans Phémios.

`phemios_control` commande le lecteur de Phémios. `phemios_application` pilote sa navigation, ses filtres, ses préférences non secrètes, sa file, ses médias et les annotations du compte sélectionné. Il réutilise les mêmes contrôleurs que les boutons de l’App ; Aède conserve les règles du catalogue et des données personnelles.

## Une seule lecture

En mode Phémios, lancer une lecture par le relais utilise le lecteur existant, son onde, sa file et son historique. Le compagnon refuse la lecture CLI autonome pour éviter un second son indépendant. Déconnecter l’assistant ne stoppe pas le lecteur de Phémios ; demandez explicitement une pause ou un arrêt.

## Compte et permissions

Le relais est disponible avec un compte local ou serveur connecté, autorisé à lire. Chaque commande reste liée à cette session et à son contrôle parental. Un changement de compte ou de règles retire les anciennes demandes. Aucun mot de passe ni jeton Aède n’est transmis au modèle.

Les favoris, étoiles, notes et étiquettes envoyés par le relais concernent le compte sélectionné et actualisent directement l’interface. Les annotations de la CLI conservent leur propriétaire local historique.

Les tags des fichiers demandent un compte administrateur. Chaque lot passe par une confirmation dans Phémios. Un administrateur secondaire saisit le mot de passe du principal dans cette fenêtre.

## Pour commencer

Lisez la [configuration](configuration.md), puis les [commandes et exemples](commands.md). Le contrat des tâches CLI et le profil HTTP limité à la consultation restent décrits dans la [documentation MCP Aède](https://craft-and-code.github.io/aede/docs/fr/server/mcp.html).
