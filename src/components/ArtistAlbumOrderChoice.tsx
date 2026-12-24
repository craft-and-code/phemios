import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
import { artistAlbumOrders, type ArtistAlbumOrder } from "../library/artist-presentation";

/** The same album selection preference applies to artist cards and editorial rows. */
export function ArtistAlbumOrderChoice(props: {
  value: ArtistAlbumOrder;
  onChange: (value: ArtistAlbumOrder) => void;
}) {
  const label = () => t("Albums mis en avant chez les artistes");
  const options = () => {
    const labels: Record<ArtistAlbumOrder, string> = {
      automatic: t("Sélection automatique"),
      newest: t("Dernières parutions"),
      oldest: t("Premières parutions"),
      "recently-added": t("Derniers ajouts à la bibliothèque"),
      "top-rated": t("Mieux notés"),
      favourites: t("Favoris d’abord"),
      random: t("Au hasard"),
      "least-listened": t("Moins écoutés récemment"),
    };
    return artistAlbumOrders.map((value) => ({ value, label: labels[value] }));
  };
  return (
    <label>
      {label()}
      <ChoiceSelect
        label={label()}
        value={props.value}
        options={options()}
        onChange={(value) => {
          const order = artistAlbumOrders.find((choice) => choice === value);
          if (order) props.onChange(order);
        }}
      />
    </label>
  );
}
