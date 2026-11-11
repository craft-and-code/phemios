import { expect, waitFor, within, userEvent } from "storybook/test";
import { t } from "../../../src/i18n";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { CountryGlobe } from "../../../src/components/CountryGlobe";
import { controlledValue } from "../fixtures/controlled";
import { artists, loadCountries } from "../fixtures/countries";
const meta = {
  title: "Media/CountryGlobe",
  component: CountryGlobe,
  args: { artists, loadCountries, selected: [], onSelect: () => {} },
  render: (args) => {
    const [selected, change] = controlledValue<readonly (string | null)[]>(() => args.selected);
    return (
      <CountryGlobe
        {...args}
        selected={selected()}
        onSelect={(country, additive) => {
          if (country === undefined) change([]);
          else
            change(
              additive
                ? selected().includes(country)
                  ? selected().filter((v) => v !== country)
                  : [...selected(), country]
                : [country],
            );
        }}
      />
    );
  },
  parameters: {
    docs: {
      description: {
        component:
          "Real globe and country controls with fictional artists and local public borders. No country service, account or geolocation is requested.",
      },
    },
  },
} satisfies Meta<typeof CountryGlobe>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("combobox", { name: t("Pays") })).toBeVisible());
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    const selector = canvas.getByRole("combobox", { name: t("Pays") });
    const display = canvasElement.querySelector(".globe-display")!;
    const gap = () => display.getBoundingClientRect().top - selector.getBoundingClientRect().bottom;
    expect(gap()).toBeGreaterThanOrEqual(16);
    for (let step = 0; step < 3; step++)
      await userEvent.click(canvas.getByRole("button", { name: t("Agrandir le globe") }));
    expect(gap()).toBeGreaterThanOrEqual(16);

    const summary = canvasElement.querySelector(".globe-help summary")!;
    const arrow = summary.querySelector("svg")!.getBoundingClientRect();
    const label = summary.querySelector("span")!.getBoundingClientRect();
    expect(Math.abs(arrow.top + arrow.height / 2 - (label.top + label.height / 2))).toBeLessThan(1);
    expect(label.left - arrow.right).toBe(6);
    expect(getComputedStyle(canvasElement.querySelector(".globe-panel")!).userSelect).toBe("none");
    expect(getComputedStyle(canvas.getByRole("img", { name: /Globe/ })).userSelect).toBe("none");
    const panel = canvasElement.querySelector(".globe-panel")!;
    const closedInset =
      panel.getBoundingClientRect().bottom - summary.getBoundingClientRect().bottom;
    await userEvent.click(summary);
    const explanation = canvasElement.querySelector(".globe-help p")!;
    const openInset =
      panel.getBoundingClientRect().bottom - explanation.getBoundingClientRect().bottom;
    expect(openInset).toBeCloseTo(closedInset, 0);
    expect(canvasElement.textContent).not.toContain(
      "L’origine vient des informations d’artiste disponibles dans Aède.",
    );
    canvasElement.dataset.globeSpacingChecked = "passed";
  },
};

export const SouthPole: Story = { args: { focus: "AQ" } };
