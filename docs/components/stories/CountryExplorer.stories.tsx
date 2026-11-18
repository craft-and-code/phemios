import boundaries from "../../../public/geography/countries.json";
import { createSignal } from "solid-js";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { t } from "../../../src/i18n";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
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

export const ResponsiveLayout: Story = {
  render: (args) => {
    const [compact, setCompact] = createSignal(false);
    return (
      <main style={{ width: "min(820px, 100%)" }}>
        <StickyHeader shell>
          <div class="catalog-tools">
            <CatalogActions
              compact={compact()}
              reverse={false}
              onCompact={() => setCompact(true)}
              onGrid={() => setCompact(false)}
              onReverse={() => {}}
            />
          </div>
        </StickyHeader>
        <section
          class="page library-page country-library"
          classList={{ "density-compact": compact() }}
        >
          <div class="country-layout">
            <CountryExplorer {...args} />
            <div class="library-results">
              <div class="album-grid">
                {["Camille Laurent", "Jules Morin"].map((title, index) => (
                  <AlbumCardView
                    href="#"
                    title={title}
                    year=""
                    artwork={<div class="artwork" data-palette={index + 1} />}
                    actions={null}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const page = canvasElement.querySelector<HTMLElement>(".library-page")!;
    const globe = page.querySelector<HTMLElement>(".globe-panel")!;
    const choices = page.querySelector(".choice-chips")!;
    const rows = page.querySelector(".library-results")!;
    const layout = () => [globe, choices, rows].map((node) => node.getBoundingClientRect());
    const [map, chips, results] = layout();
    expect(chips!.left).toBeGreaterThan(map!.right);
    expect(chips!.top).toBeCloseTo(map!.top, 0);
    expect(results!.left).toBeCloseTo(map!.left, 0);
    expect(results!.right).toBeCloseTo(chips!.right, 0);
    expect(results!.top).toBeGreaterThan(Math.max(map!.bottom, chips!.bottom));
    const selector = globe.querySelector(".radio-globe-country")!.getBoundingClientRect();
    const display = globe.querySelector("canvas")!.getBoundingClientRect();
    expect(selector.width).toBeCloseTo(map!.width / 2, 0);
    expect(display.top).toBeCloseTo(map!.top, 0);
    expect(display.bottom).toBeCloseTo(map!.bottom, 0);
    const gridButton = within(canvasElement).getByRole("button", { name: "Vue en grille" });
    const toolbarGap = chips!.top - gridButton.getBoundingClientRect().bottom;
    expect(toolbarGap).toBeGreaterThanOrEqual(8);
    expect(toolbarGap).toBeLessThanOrEqual(20);
    expect(selector.left).toBeGreaterThanOrEqual(display.right - 1);
    const help = globe.querySelector<HTMLDetailsElement>(".globe-help")!;
    expect(help.open).toBe(true);
    const caption = globe.querySelector(".globe-country")!.getBoundingClientRect();
    expect(
      help.querySelector("summary")!.getBoundingClientRect().top - caption.bottom,
    ).toBeLessThanOrEqual(8);
    const zoom = globe.querySelector(".globe-zoom")!.getBoundingClientRect();
    const controls = [...globe.querySelectorAll(".globe-zoom button")].map((control) =>
      control.getBoundingClientRect(),
    );
    for (let index = 1; index < controls.length; index++) {
      expect(controls[index]!.top).toBeCloseTo(controls[0]!.top, 0);
      expect(controls[index]!.left).toBeGreaterThan(controls[index - 1]!.right);
    }
    const countrySelect = within(globe).getByRole("combobox", { name: t("Pays") });
    expect(zoom.top).toBeGreaterThanOrEqual(
      help.querySelector("p")!.getBoundingClientRect().bottom + 8,
    );
    expect(controls[0]!.left).toBeCloseTo(countrySelect.getBoundingClientRect().left, 0);
    expect(zoom.bottom).toBeLessThanOrEqual(map!.bottom - 8);

    const helpTrigger = help.querySelector("summary")!;
    await userEvent.click(helpTrigger);
    expect(help.open).toBe(false);
    expect(globe.getBoundingClientRect().height).toBeCloseTo(map!.height, 0);
    expect(rows.getBoundingClientRect().top).toBeCloseTo(results!.top, 0);
    await userEvent.click(helpTrigger);
    expect(help.open).toBe(true);

    const [first, second] = rows.querySelectorAll(".album-card");
    expect(first!.getBoundingClientRect().top).toBeCloseTo(second!.getBoundingClientRect().top, 0);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Liste compacte" }));
    expect(first!.getBoundingClientRect().width).toBeCloseTo(results!.width, 0);
    expect(second!.getBoundingClientRect().top).toBeGreaterThan(
      first!.getBoundingClientRect().bottom,
    );
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Vue en grille" }));

    page.style.width = "min(100%, 380px)";
    await waitFor(() => {
      const [map, chips, results] = layout();
      expect(chips!.top).toBeGreaterThan(map!.bottom);
      expect(results!.top).toBeGreaterThan(chips!.bottom);
      const controls = [...globe.querySelectorAll(".globe-zoom button")].map((control) =>
        control.getBoundingClientRect(),
      );
      for (const control of controls) {
        expect(control.top).toBeCloseTo(controls[0]!.top, 0);
        expect(control.left).toBeGreaterThanOrEqual(map!.left);
        expect(control.right).toBeLessThanOrEqual(map!.right);
      }
      expect(controls[0]!.left).toBeCloseTo(countrySelect.getBoundingClientRect().left, 0);
      expect(help.open).toBe(true);
      expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
    });
    page.style.removeProperty("width");
    canvasElement.dataset.countryLayoutChecked = "passed";
  },
};

export const ManyCountries: Story = {
  ...ResponsiveLayout,
  args: {
    artists: boundaries.map((country) => ({ country: country.name, countryCode: country.code })),
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await waitFor(() => expect(view.getByRole("combobox", { name: t("Pays") })).toBeVisible());
    const map = canvasElement.querySelector<HTMLElement>(".globe-panel")!;
    const choices = canvasElement.querySelector<HTMLElement>(".choice-chips")!;
    const results = canvasElement.querySelector(".library-results")!;
    const initial = map.getBoundingClientRect();
    const initialChoices = choices.getBoundingClientRect();
    if (initialChoices.left >= initial.right)
      expect(initialChoices.height).toBeCloseTo(initial.height, 0);
    else {
      expect(initialChoices.top).toBeGreaterThan(initial.bottom);
      expect(initialChoices.height).toBeLessThanOrEqual(
        parseFloat(getComputedStyle(choices).maxBlockSize) + 1,
      );
    }
    expect(choices.scrollHeight).toBeGreaterThan(choices.clientHeight);
    expect(choices.scrollWidth).toBeLessThanOrEqual(choices.clientWidth + 1);
    const resultOffset = () =>
      results.getBoundingClientRect().top - map.getBoundingClientRect().top;
    const resultTop = resultOffset();
    const help = map.querySelector<HTMLDetailsElement>(".globe-help")!;
    await userEvent.click(help.querySelector("summary")!);
    expect(help.open).toBe(false);
    expect(map.getBoundingClientRect().height).toBeCloseTo(initial.height, 0);
    expect(choices.getBoundingClientRect().height).toBeCloseTo(initialChoices.height, 0);
    expect(resultOffset()).toBeCloseTo(resultTop, 0);
    await userEvent.click(help.querySelector("summary")!);
    const last = choices.querySelector<HTMLButtonElement>("button:last-child")!;
    last.focus();
    await waitFor(() => expect(choices.scrollTop).toBeGreaterThan(0));
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      choices.getBoundingClientRect().bottom,
    );
    expect(resultOffset()).toBeCloseTo(resultTop, 0);
    const first = choices.querySelector<HTMLButtonElement>("button")!;
    first.focus();
    await waitFor(() => expect(choices.scrollTop).toBe(0));
    first.blur();
    canvasElement.dataset.countryOverflowChecked = "passed";
  },
};

export const ManyCountriesNarrow: Story = {
  ...ManyCountries,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
