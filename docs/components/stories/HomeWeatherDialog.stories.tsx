import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { HomeWeatherDialogView as HomeWeatherDialog } from "../../../src/components/home-dashboard/WeatherDialogView";
import type { HomeWeatherLocation } from "../../../src/home/weather";
const city: HomeWeatherLocation = {
  name: "Paris, Île-de-France, France",
  latitude: 48.85,
  longitude: 2.35,
};
const meta = {
  title: "Home/WeatherDialog",
  component: HomeWeatherDialog,
  args: {
    open: true,
    identity: "fictional-owner",
    onChoose: () => {},
    onClose: () => {},
    services: {
      search: async () => [city],
      locate: async () => {
        throw Error("Accès à la position refusé. Recherchez une ville.");
      },
    },
  },
  render: (args) => {
    const [open, setOpen] = createSignal(args.open),
      [selected, setSelected] = createSignal(""),
      [identity, setIdentity] = createSignal(args.identity);
    return (
      <>
        <HomeWeatherDialog
          {...args}
          open={open()}
          identity={identity()}
          onChoose={(location) => {
            setSelected(location.name);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
        <output aria-label="Ville choisie">{selected()}</output>
        <button type="button" onClick={() => setIdentity({})}>
          Changer de propriétaire météo
        </button>
      </>
    );
  },
} satisfies Meta<typeof HomeWeatherDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
export const CitySearch: Story = {
  play: async ({ canvasElement }) => {
    const body = within(document.body),
      dialog = await body.findByRole("dialog", { name: "Météo de mon accueil" }),
      c = within(dialog);
    expect(document.querySelector("dialog:modal")).toBe(dialog);
    expect(c.getByRole("button", { name: "Rechercher" })).toBeDisabled();
    await userEvent.type(c.getByRole("searchbox", { name: "Ville ou code postal" }), "Paris");
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    await userEvent.click(await c.findByRole("button", { name: city.name }));
    expect(body.queryByRole("dialog")).toBeNull();
    expect(within(canvasElement).getByLabelText("Ville choisie")).toHaveTextContent(city.name);
    canvasElement.dataset.homeWeatherDialogChecked = "passed";
  },
};
export const PositionRefused: Story = {
  play: async ({ canvasElement }) => {
    const body = within(document.body),
      c = within(await body.findByRole("dialog"));
    await userEvent.click(c.getByRole("button", { name: "Ma position" }));
    expect(await c.findByText("Accès à la position refusé. Recherchez une ville.")).toBeVisible();
    await userEvent.type(c.getByRole("searchbox", { name: "Ville ou code postal" }), "Paris");
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    expect(await c.findByRole("button", { name: city.name })).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Fermer" }));
    canvasElement.dataset.homeWeatherDialogChecked = "passed";
  },
};
export const OwnerRetired: Story = {
  render: (args) => {
    const [identity, setIdentity] = createSignal(args.identity),
      [selected, setSelected] = createSignal("");
    let finish!: (rows: HomeWeatherLocation[]) => void;
    return (
      <>
        <HomeWeatherDialog
          {...args}
          identity={identity()}
          services={{
            search: () =>
              new Promise((resolve) => {
                finish = resolve;
              }),
            locate: async () => city,
          }}
          onChoose={(value) => setSelected(value.name)}
        />
        <output aria-label="Ville choisie">{selected()}</output>
        <button
          type="button"
          id="weather-retire-owner"
          onClick={() => {
            setIdentity({});
            finish?.([city]);
          }}
        >
          Retirer le propriétaire
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(await within(document.body).findByRole("dialog"));
    await userEvent.type(c.getByRole("searchbox", { name: "Ville ou code postal" }), "Paris");
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    (canvasElement.querySelector("#weather-retire-owner") as HTMLButtonElement).click();
    await waitFor(() => expect(c.queryByRole("button", { name: city.name })).toBeNull());
    expect(within(canvasElement).getByLabelText("Ville choisie")).toHaveTextContent("");
    expect(c.getByRole("searchbox")).toHaveValue("");
    canvasElement.dataset.homeWeatherDialogChecked = "passed";
  },
};
