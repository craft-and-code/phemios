import type { MagazineEdition } from "./artist-report-themes";
import bodoni from "../../press/fonts/BodoniModa-Variable.ttf?url";
import anton from "../../press/fonts/Anton-Regular.ttf?url";
import space from "../../press/fonts/SpaceGrotesk-Variable.ttf?url";
import cormorant from "../../press/fonts/CormorantGaramond-Variable.ttf?url";
/** Redistributable, bundled families are fetched only for the selected magazine edition. */
export const artistReportFontUrls: Record<MagazineEdition, string> = {
  editorial: bodoni,
  nocturne: anton,
  studio: space,
  panorama: cormorant,
};
