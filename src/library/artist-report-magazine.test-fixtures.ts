import { reportFixture } from "./artist-report.test-fixtures";
import type { ArtistReport } from "./artist-report";
/** Fictional editorial copy and generated illustration are never used for real artists. */
export function magazineFixture(): ArtistReport {
  const report = structuredClone(reportFixture);
  delete report.artist.biographyCredit;
  if (report.artist.activity) report.artist.activity.sourceId = null;
  report.imageNotice =
    "Document de démonstration : artiste fictif et photographie d’illustration générée. Les données servent uniquement à présenter les mises en page de Phémios.";
  report.artist.biography = `Camille Laurent est une artiste fictive, imaginée pour cette édition de démonstration. Sa musique se construit autour d’une idée simple : laisser les instruments respirer. La voix se tient au plus près du microphone, le piano dessine des harmonies ouvertes et la contrebasse garde une pulsation souple. Ce portrait montre comment Phémios peut donner une forme éditoriale aux informations conservées dans une bibliothèque musicale.

== Un dialogue de timbres ==
Le projet Northern Lights réunit ici des personnalités complémentaires. Les arrangements font une place au silence autant qu’aux notes. Un motif de quelques mesures peut devenir le point de départ d’une longue conversation ; ailleurs, une mélodie reste presque nue. Les couleurs du jazz et de la soul se croisent sans chercher à effacer leurs différences. L’équilibre tient à l’écoute entre les musiciens, à la façon dont chacun laisse une phrase se terminer avant de lui répondre.

La discographie fictive présentée dans ces pages alterne les sessions de studio et les enregistrements de concert. À l’horizon explore un son acoustique et rapproché. Échos et lumières ouvre le cadre, avec des textures plus amples et une attention particulière aux résonances. Le concert Night on stage laisse entendre une autre énergie : les respirations changent, les introductions s’allongent, les transitions deviennent des moments de jeu. Chaque disque conserve ainsi sa propre identité.

== Une bibliothèque, plusieurs récits ==
Les pochettes, les dates et les crédits racontent aussi une histoire. Une participation fait apparaître un autre ensemble ; une compilation replace une chanson dans un contexte différent. Phémios distingue ces relations des albums principaux et conserve la différence entre les éditions possédées et les sorties encore manquantes. Le document ne prétend pas remplacer une discographie universelle : il met en scène ce que la bibliothèque connaît, avec ses sources et ses limites.

Les annotations personnelles terminent le parcours. Elles peuvent garder la mémoire d’une écoute au casque, d’un concert à retrouver ou d’une comparaison entre deux éditions. Ce carnet accompagne les faits sans les transformer. La mise en page change d’une édition à l’autre, mais les informations restent les mêmes : une couverture pour entrer dans l’univers, des repères pour situer l’artiste, un récit pour prendre le temps de lire et une discographie pour poursuivre l’exploration.`;
  return report;
}
