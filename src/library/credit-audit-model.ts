/** Shared status vocabulary, without network or native application state. */
export const creditAuditLabels = {
  credited: "Avec crédits",
  waiting: "Recherche à faire",
  unidentified: "ID manquant",
  empty: "Aucun crédit",
  untrusted: "À vérifier",
} as const;
export type CreditStatus = keyof typeof creditAuditLabels;
export const creditAuditStatuses = Object.keys(creditAuditLabels) as CreditStatus[];
