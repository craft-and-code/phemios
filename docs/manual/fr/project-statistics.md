# Statistiques du projet

Instantané généré le 2026-11-07T08:11:42+00:00.

- Fichiers source : 1 907
- Lignes physiques : 230 911
- Lignes non vides : 228 102
- Commits accessibles depuis HEAD : 463

Les lignes physiques comprennent les commentaires et les lignes vides. Le périmètre couvre les sources rédigées du moteur, de l’interface, des tests, des outils et du site, y compris les modifications locales non committées. Les dépendances tierces, sorties générées, fichiers cachés, documents Markdown, JSON, manifests, fichiers de verrouillage et médias sont exclus. Ce total ne mesure ni la qualité ni les performances.

Le nombre de commits comprend tous les ancêtres de HEAD, merges compris, dans l’historique local complet. Il ne compte pas les modifications non committées et ne représente pas le nombre de commits déjà publiés. Aucun nombre de tests réussis n’est déduit de ce relevé.

## Par langage

- CSS: 17 769
- HTML: 707
- JavaScript: 6 459
- Python: 91
- Rust: 46 531
- Shell: 94
- TypeScript: 159 260

## Reproduire le relevé

Les sites se construisent indépendamment à partir de cet instantané conservé dans leur dépôt. La commande facultative de maintenance réutilise le compteur d’Aède :

```sh
python3 ../aede/tools/publish-sibling-statistics.py --root . --project phemios
```

Périmètre : `core/`, `crates/`, `src/`, `src-tauri/`, `packages/`, `scripts/`, `tools/`, `site/`, `tests/`, `docs/components/`.

Révision HEAD : `b19a830442cfcfad21ffd1e4bd7021d920cfb0d5`.

[JSON](../../project-statistics.json)
