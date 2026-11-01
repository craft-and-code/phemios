import { collectionSummary, editCollectionDefinition } from "./collection-content";
import { projectRule, type CollectionSearchTarget, type RuleDocument } from "./query-editor";
import { t } from "../i18n";
/** Graphical editing never creates a replacement collection or changes its immutable owner/ID. */
export async function saveCollectionSearch(
  target: CollectionSearchTarget,
  document: RuleDocument,
  current: () => boolean,
) {
  collectionSummary(target.row);
  if (target.row.kind !== "smart")
    throw new Error(t("Réactivez la règle avant sa modification graphique."));
  const compiled = await projectRule({ document }, target.source, target.owner, current);
  if (!compiled || !current()) return;
  return editCollectionDefinition(
    target.row,
    target.name,
    compiled.expression,
    target.source,
    target.owner,
    current,
  );
}
