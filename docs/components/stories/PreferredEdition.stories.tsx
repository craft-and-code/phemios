import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { PreferredEditionView } from "../../../src/components/PreferredEditionView";
const options = [
  { value: "", label: "Édition affichée — sans préférence" },
  { value: "original", label: "Horizons · 1991 · CD · HC-102" },
  { value: "remaster", label: "Horizons · 2024 · Remaster · FLAC 24 bits / 96 kHz" },
];
const meta = { title: "Catalog/PreferredEdition", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Album: Story = {
  render: () => {
    const [value, setValue] = createSignal("");
    return (
      <article class="page album-page">
        <div class="album-hero">
          <div class="detail-hero-text">
            <h1>Horizons</h1>
            <PreferredEditionView value={value()} options={options} onChange={setValue} />
            <output data-choice>{value()}</output>
          </div>
        </div>
      </article>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      choose = canvas.getByRole("combobox", { name: "Édition à lire par défaut" });
    await userEvent.click(choose);
    await userEvent.click(within(document.body).getByRole("option", { name: options[2]!.label }));
    expect(canvasElement.querySelector("[data-choice]")).toHaveTextContent("remaster");
    const bounds = canvasElement.querySelector(".preferred-edition")!.getBoundingClientRect(),
      button = choose.getBoundingClientRect(),
      helper = canvasElement.querySelector(".preferred-edition > small")!.getBoundingClientRect();
    expect(button.left).toBeGreaterThanOrEqual(bounds.left);
    expect(button.right).toBeLessThanOrEqual(bounds.right);
    expect(helper.top).toBeGreaterThanOrEqual(button.bottom + 3);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.preferredEditionChecked = "passed";
  },
};
export const Pending: Story = {
  render: () => (
    <PreferredEditionView
      value="original"
      options={options}
      disabled
      onChange={() => {
        throw Error("disabled selection");
      }}
    />
  ),
  play: ({ canvasElement }) => {
    expect(within(canvasElement).getByRole("combobox")).toBeDisabled();
  },
};

export const Conflict: Story = {
  render: () => {
    const [conflict, setConflict] = createSignal(true),
      [value, setValue] = createSignal("");
    return (
      <PreferredEditionView
        value={value()}
        conflict={conflict()}
        options={options}
        onChange={(next) => {
          setValue(next);
          setConflict(false);
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      choose = canvas.getByRole("combobox");
    expect(canvas.getByRole("status")).toHaveTextContent("Plusieurs éditions sont préférées.");
    expect(choose).not.toBeDisabled();
    await userEvent.click(choose);
    await userEvent.click(within(document.body).getByRole("option", { name: options[1]!.label }));
    expect(canvas.queryByRole("status")).toBeNull();
    expect(choose).toHaveTextContent(options[1]!.label);
    const bounds = canvasElement.querySelector(".preferred-edition")!.getBoundingClientRect();
    expect(choose.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.preferredEditionConflictChecked = "passed";
  },
};
