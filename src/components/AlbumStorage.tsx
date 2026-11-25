import { t } from "../i18n";
import { fileSize } from "../library/detail-format";
import type { AlbumStorage as Storage } from "../library/album-storage";
/** Select the engine's total or disc projection, never apportion shared image bytes in the client. */
export function AlbumStorage(props: {
  storage?: Storage | undefined;
  disc?: number | null | undefined;
  bytes?: number | null;
  label?: string;
  title?: string;
}) {
  const bytes = () =>
    props.bytes !== undefined
      ? props.bytes
      : props.disc === undefined
        ? props.storage?.total_bytes
        : props.storage?.discs.find((row) => row.disc === props.disc)?.bytes;
  return (
    <small
      class="track-duration-total"
      aria-label={props.label ?? t("Poids de la sélection")}
      title={
        props.title ??
        t("Taille des fichiers audio source. Une image partagée est comptée une seule fois.")
      }
    >
      {props.label ?? t("Poids")} ·{" "}
      {typeof bytes() === "number" ? fileSize(bytes()!) : t("Inconnu")}
    </small>
  );
}
