export interface HomeQuote {
  text: string;
  author: string;
  work: string;
  source: string;
}
/** Original French excerpts checked against the linked editions; no live quotation-service dependency. */
export const homeQuotes: readonly HomeQuote[] = [
  {
    text: "De la musique avant toute chose,",
    author: "Paul Verlaine",
    work: "Art poétique",
    source: "https://fr.wikisource.org/wiki/Page:Verlaine_-_Œuvres_complètes,_Vanier,_I.djvu/321",
  },
  {
    text: "Rien ne sert de courir ; il faut partir à point",
    author: "Jean de La Fontaine",
    work: "Le Lièvre et la Tortue",
    source:
      "https://fr.wikisource.org/wiki/Fables_de_La_Fontaine_(éd._1874)/Le_Lièvre_et_la_Tortue",
  },
  {
    text: "Le cœur a ses raisons, que la raison ne connaît point.",
    author: "Blaise Pascal",
    work: "Pensées",
    source: "https://fr.wikisource.org/wiki/Pensées_(Pascal)/2e_éd._Desprez/Texte_entier",
  },
  {
    text: "il faut cultiver notre jardin",
    author: "Voltaire",
    work: "Candide, chapitre XXX",
    source: "https://fr.wikisource.org/wiki/Candide,_ou_l’Optimisme/Garnier_1877/Texte_entier",
  },
  {
    text: "je pense, donc je suis",
    author: "René Descartes",
    work: "Discours de la méthode, quatrième partie",
    source: "https://fr.wikisource.org/wiki/Discours_de_la_méthode_(éd._Cousin)/Quatrième_partie",
  },
  {
    text: "Là, tout n’est qu’ordre et beauté,\nLuxe, calme et volupté.",
    author: "Charles Baudelaire",
    work: "L’Invitation au voyage",
    source: "https://fr.wikisource.org/wiki/Les_Fleurs_du_mal_(1861)/L’Invitation_au_voyage",
  },
  {
    text: "Vingt fois sur le métier remettez votre ouvrage",
    author: "Nicolas Boileau",
    work: "L’Art poétique, chant I",
    source: "https://fr.wikisource.org/wiki/Page:Boileau_-_Œuvres_poétiques,_édition_1872.djvu/219",
  },
];
/** Consecutive local calendar dates choose different entries even over DST and year boundaries. */
export function dailyHomeQuote(now: number): HomeQuote | undefined {
  const date = new Date(now);
  if (!Number.isFinite(date.getTime())) return undefined;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return homeQuotes[((day % homeQuotes.length) + homeQuotes.length) % homeQuotes.length];
}
