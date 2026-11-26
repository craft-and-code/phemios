import { For, createSignal, createUniqueId } from "solid-js";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { t } from "../i18n";
import { grades, moneyValue, readMoney, type Money, type PhysicalItem, type Wear } from "./model";
export function PhysicalField(props: {
  label: string;
  name: string;
  value: string;
  onInput: (v: string) => void;
  type?: string;
  required?: boolean;
  max?: number;
  inputMode?: "numeric" | "decimal" | "text";
}) {
  const id = createUniqueId();
  return (
    <label class="physical-field" for={id}>
      <span>
        {t(props.label)}
        {props.required ? " *" : ""}
      </span>
      <input
        id={id}
        name={props.name}
        type={props.type ?? "text"}
        value={props.value}
        required={props.required}
        maxlength={props.max ?? 1024}
        inputmode={props.inputMode}
        autocomplete="off"
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />
    </label>
  );
}
/** Preserve the application combobox and its keyboard contract for every inventory choice. */
export function PhysicalSelect(props: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <div class="physical-field" data-field={props.name}>
      <span>{t(props.label)}</span>
      <ChoiceSelect
        label={t(props.label)}
        value={props.value}
        onChange={props.onChange}
        options={props.options.map((row) => ({ ...row, label: t(row.label) }))}
      />
    </div>
  );
}
/** Keep the raw editing text so entering 12.50 never reformats it midway through typing. */
export function PhysicalMoney(props: {
  label: string;
  value: Money | null;
  onChange: (v: Money | null) => void;
}) {
  const id = createUniqueId(),
    [raw, setRaw] = createSignal(moneyValue(props.value)),
    [currency, setCurrency] = createSignal(props.value?.currency ?? "EUR");
  let input!: HTMLInputElement;
  function update(value: string, unit: string) {
    input.setCustomValidity("");
    try {
      props.onChange(readMoney(value, unit));
    } catch (error) {
      input.setCustomValidity(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <fieldset class="physical-money">
      <legend>{t(props.label)}</legend>
      <div>
        <input
          ref={(element) => {
            input = element;
          }}
          aria-label={t(props.label)}
          id={id}
          name={`${id}-amount`}
          inputmode="decimal"
          value={raw()}
          onInput={(e) => {
            setRaw(e.currentTarget.value);
            update(e.currentTarget.value, currency());
          }}
        />
        <div class="physical-money-currency">
          <ChoiceSelect
            label={t("Devise")}
            value={currency()}
            options={["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD"].map((value) => ({
              value,
              label: value,
            }))}
            onChange={(value) => {
              setCurrency(value);
              update(raw(), value);
            }}
          />
        </div>
      </div>
    </fieldset>
  );
}
export function PhysicalGrades(props: {
  item: PhysicalItem;
  onChange: (v: PhysicalItem["condition"]) => void;
}) {
  const labels = {
    media: "État du support",
    sleeve: "État de la pochette",
    case: "État du boîtier",
    booklet: "État du livret",
  };
  return (
    <div class="physical-fields">
      <For each={Object.entries(labels)}>
        {([key, label]) => (
          <PhysicalSelect
            name={key}
            label={label}
            value={props.item.condition[key as keyof typeof labels]}
            onChange={(v) => props.onChange({ ...props.item.condition, [key]: v })}
            options={[...grades, ...(key === "media" ? [] : ["Generic", "None"])].map((value) => ({
              value,
              label: value || t("Non évalué"),
            }))}
          />
        )}
      </For>
    </div>
  );
}
export function PhysicalWear(props: { wear: Wear; onChange: (value: Wear) => void }) {
  const labels = {
    edges: "Bords et coins",
    ring: "Marques circulaires",
    creases: "Plis",
    fading: "Décoloration",
    scuffs: "Rayures du boîtier",
  };
  return (
    <div class="physical-wear-controls">
      <For each={Object.entries(labels)}>
        {([key, label]) => {
          const id = createUniqueId();
          return (
            <label for={id}>
              <span>{t(label)}</span>
              <input
                id={id}
                name={key}
                type="range"
                min="0"
                max="100"
                value={props.wear[key as keyof Wear]}
                onInput={(e) =>
                  props.onChange({ ...props.wear, [key]: Number(e.currentTarget.value) })
                }
              />
              <output for={id}>{props.wear[key as keyof Wear]} %</output>
            </label>
          );
        }}
      </For>
    </div>
  );
}
