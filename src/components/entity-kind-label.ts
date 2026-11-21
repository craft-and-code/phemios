import { t } from "../i18n";
import type { PersonalItemKind } from "../library/personal-items";
/** The result kind describes the clicked identity, independently of its selection reason. */
export function entityKindLabel(kind: PersonalItemKind): string {
  return { album: t("Album"), track: t("Piste"), artist: t("Artiste"), label: t("Label") }[kind];
}
