import { batch, createEffect, createSignal } from "solid-js";
import { t } from "../i18n";
import type { PlayerVolume } from "./players";
import type { TransferOptions } from "./transfers";
/** Destination-dependent conversion recipe; no filesystem or native writes. */
export function createTransferRecipe(
  volumes: () => readonly PlayerVolume[] | undefined,
  pending: () => boolean,
) {
  const [selected, setSelected] = createSignal(""),
    [destinations, setDestinations] = createSignal<string[]>([]);
  const [options, setOptions] = createSignal<TransferOptions>({
    format: "original",
    verify: true,
    replace: false,
  });
  createEffect(() => {
    const ids = destinations(),
      available = volumes();
    if (!pending() && available) {
      const remaining = ids.filter((key) =>
        available.some((row) => row.id === key && row.available !== false),
      );
      if (remaining.length !== ids.length)
        batch(() => {
          setDestinations(remaining);
          setSelected(remaining[0] ?? "");
        });
    }
    if (!selected()) resetRecipe(true);
  });
  function resetRecipe(verify: boolean) {
    setOptions(({ includeExcluded }) => ({
      format: "original",
      verify,
      replace: false,
      ...(includeExcluded !== undefined ? { includeExcluded } : {}),
    }));
  }
  function adapt(value: string) {
    const adapter = volumes()?.find((row) => row.id === value)?.adapter;
    if (adapter === "ipod") resetRecipe(false);
    else if (adapter === "mtp") setOptions((previous) => ({ ...previous, replace: false }));
  }
  function toggle(value: string) {
    const previous = destinations();
    const next = previous.includes(value)
      ? previous.filter((id) => id !== value)
      : [...previous, value];
    if (next.length > 8) throw Error(t("Sélection de destinations invalide (maximum 8)."));
    if (
      next.length > 1 &&
      next.some((id) =>
        ["ipod", "mtp"].includes(volumes()?.find((row) => row.id === id)?.adapter ?? ""),
      )
    )
      throw Error(t("L’iPod et le MTP doivent être transférés séparément."));
    batch(() => {
      setDestinations(next);
      setSelected(next[0] ?? "");
      adapt(next[0] ?? "");
    });
  }
  return {
    selected,
    destinations,
    add(value: string) {
      if (!destinations().includes(value)) toggle(value);
    },
    toggle,
    options,
    setOptions,
    select(value: string) {
      batch(() => {
        setSelected(value);
        setDestinations(value ? [value] : []);
      });
      adapt(value);
    },
  };
}
