import { createEffect, createSignal, on } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
import type { PersonalSortMode } from "../library/personal-sort";

/** One sort selector for the three annotation views. Direction uses the adjacent catalogue toggle. */
export function PersonalSortSelect(props: {
  value: PersonalSortMode;
  reverse: boolean;
  onChange: (value: PersonalSortMode) => void;
}) {
  const [announcement, announce] = createSignal("");
  const options = () => [
    { value: "added", label: t("Ordre d’ajout") },
    { value: "alphabetical", label: t("Ordre alphabétique") },
  ];
  createEffect(
    on(
      [() => props.value, () => props.reverse],
      ([value, reverse]) => {
        const label = options().find((option) => option.value === value)!.label;
        announce(reverse ? t("{0} · inversé", label) : label);
      },
      { defer: true },
    ),
  );
  return (
    <div class="personal-sort-select">
      <ChoiceSelect
        label={t("Trier par")}
        options={options()}
        value={props.value}
        onChange={(value) => {
          if (value === "added" || value === "alphabetical") props.onChange(value);
        }}
      />
      <span class="sr-only" role="status">
        {announcement()}
      </span>
    </div>
  );
}
