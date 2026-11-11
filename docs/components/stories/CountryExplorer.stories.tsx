import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { t } from "../../../src/i18n";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { CountryExplorer } from "../../../src/components/CountryExplorer";
import { controlledValue } from "../fixtures/controlled";
import { artists, loadCountries } from "../fixtures/countries";
const meta = {
  title: "Media/CountryExplorer",
  component: CountryExplorer,
  args: { artists, loadCountries, selected: [], onSelect: () => {} },
  render: (args) => {
    const [selected, change] = controlledValue<readonly (string | null)[]>(() => args.selected);
    return (
      <CountryExplorer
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
} satisfies Meta<typeof CountryExplorer>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await waitFor(() => expect(view.getByRole("combobox", { name: t("Pays") })).toBeVisible());
    const choices = within(view.getByRole("group", { name: t("Pays d’origine") }));
    const globe = canvasElement.querySelector("canvas")!;
    const hoverCenter = () => {
      const box = globe.getBoundingClientRect();
      globe.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: box.left + box.width / 2,
          clientY: box.top + box.height / 2,
        }),
      );
    };
    const caption = canvasElement.querySelector(".globe-country")!;
    for (const name of ["États-Unis", "France"]) {
      await userEvent.click(choices.getByRole("button", { name }));
      await waitFor(() => {
        hoverCenter();
        expect(caption).toHaveTextContent(name);
      });
    }
    // Re-selecting the same capsule must still restore the country after manual rotation.
    globe.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await userEvent.click(choices.getByRole("button", { name: "France" }));
    await waitFor(() => {
      hoverCenter();
      expect(caption).toHaveTextContent("France");
    });
    // Additive selection focuses the newly chosen country without dropping the first one.
    fireEvent.click(choices.getByRole("button", { name: "États-Unis" }), {
      ctrlKey: true,
      metaKey: true,
    });
    await expect(choices.getByRole("button", { name: "France" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(choices.getByRole("button", { name: "États-Unis" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() => {
      hoverCenter();
      expect(caption).toHaveTextContent("États-Unis");
    });
    canvasElement.dataset.countryCapsuleFocusChecked = "passed";
  },
};
