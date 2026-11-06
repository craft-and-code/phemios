import { t } from "../i18n";
import { fileSize } from "../library/detail-format";
import type { AlbumStorage as Storage } from "../library/album-storage";
/** Select the engine's total or disc projection, never apportion shared image bytes in the client. */
export function AlbumStorage(props: {
  storage: Storage | undefined;
  disc: number | null | undefined;
}) {
  const bytes = () =>
    props.disc === undefined
      ? props.storage?.total_bytes
      : props.storage?.discs.find((row) => row.disc === props.disc)?.bytes;
  return (
    <small
      class="track-duration-total"
      aria-label={t("Poids de la sélection")}
      title={t("Taille des fichiers audio source. Une image partagée est comptée une seule fois.")}
    >
      {t("Poids")} · {typeof bytes() === "number" ? fileSize(bytes()!) : t("Inconnu")}
    </small>
  );
}
