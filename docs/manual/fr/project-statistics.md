# Statistiques du projet

Instantané généré le 2026-11-03T18:24:36+00:00.

- Fichiers source : 1 710
- Lignes physiques : 198 858
- Lignes non vides : 196 548
- Commits accessibles depuis HEAD : 412

Les lignes physiques comprennent les commentaires et les lignes vides. Le périmètre couvre les sources rédigées du moteur, de l’interface, des tests, des outils et du site, y compris les modifications locales non committées. Les dépendances tierces, sorties générées, fichiers cachés, documents Markdown, JSON, manifests, fichiers de verrouillage et médias sont exclus. Ce total ne mesure ni la qualité ni les performances.

Le nombre de commits comprend tous les ancêtres de HEAD, merges compris, dans l’historique local complet. Il ne compte pas les modifications non committées et ne représente pas le nombre de commits déjà publiés. Aucun nombre de tests réussis n’est déduit de ce relevé.

## Par langage

- CSS: 15 180
- HTML: 699
- JavaScript: 6 450
- Python: 91
- Rust: 42 753
- Shell: 94
- TypeScript: 133 591

## Reproduire le relevé

Les sites se construisent indépendamment à partir de cet instantané conservé dans leur dépôt. La commande facultative de maintenance réutilise le compteur d’Aède :

```sh
python3 ../aede/tools/publish-sibling-statistics.py --root . --project phemios
```

Périmètre : `core/`, `crates/`, `src/`, `src-tauri/`, `packages/`, `scripts/`, `tools/`, `site/`, `tests/`, `docs/components/`.

Révision HEAD : `ce9b99f10fcb6b984ab97e78af86417073a0d216`.

[JSON](../../project-statistics.json)
