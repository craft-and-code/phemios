import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import "../../../src/components/LibraryTools.css";
import { CatalogueDisclosure } from "../../../src/components/CatalogueDisclosure";
import { DiscNamesView } from "../../../src/components/DiscNamesView";
import type { DiscNames } from "../../../src/library/disc-names";

const disc: DiscNames = {
  reference: "release:example",
  shown: "EXAMPLE_CONCERT_DISC",
  album: "",
  artist: "",
  year: "",
  tracks: [1, 2].flatMap((programme) =>
    [1, 2, 3].map((number) => ({
      reference: `track:${programme}-${number}`,
      disc: programme,
      number,
      shown: `Track ${number}`,
      title: "",
    })),
  ),
};
const meta = { title: "Catalog/DiscNames", component: DiscNamesView } satisfies Meta<
  typeof DiscNamesView
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Untitled: Story = {
  args: {
    names: disc,
    busy: false,
    changed: false,
    tooLong: false,
    yearInvalid: false,
    onChange: () => {},
    onSave: () => {},
  },
  render: () => {
    const [names, setNames] = createSignal(disc);
    const [saved, setSaved] = createSignal(0);
    return (
      <section class="page album-page">
        <div class="catalogue-maintenance">
          <CatalogueDisclosure
            class="library-tools-panel"
            open
            heading={<span>Nommer les pistes du disque</span>}
          >
            <DiscNamesView
              names={names()}
              busy={false}
              changed={names() !== disc}
              tooLong={false}
              yearInvalid={!/^(\d{4})?$/.test(names().year)}
              onChange={setNames}
              onSave={() => setSaved(saved() + 1)}
            />
          </CatalogueDisclosure>
        </div>
        <output>{saved()}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Enregistrer et scanner" });
    expect(save).toBeDisabled();
    const title = canvas.getByRole("textbox", { name: "Titre de la piste 2 · 1" });
    expect(title).toHaveAttribute("placeholder", "Track 1");
    await userEvent.type(title, "Ouverture");
    expect(title).toHaveValue("Ouverture");
    expect(canvas.getByRole("textbox", { name: "Titre de la piste 1 · 1" })).toHaveValue("");
    await userEvent.type(canvas.getByRole("textbox", { name: "Album" }), "Soirée");
    expect(save).toBeEnabled();
    const year = canvas.getByRole("textbox", { name: "Année" });
    await userEvent.type(year, "19");
    expect(save).toBeDisabled();
    expect(canvas.getByRole("alert")).toHaveTextContent("quatre chiffres");
    await userEvent.type(year, "98");
    expect(canvas.queryByRole("alert")).toBeNull();
    await userEvent.click(save);
    expect(canvas.getByRole("status")).toHaveTextContent("1");
    const fields = [...canvasElement.querySelectorAll<HTMLElement>(".disc-names-tracks input")];
    expect(fields).toHaveLength(6);
    const left = fields.map((field) => Math.round(field.getBoundingClientRect().left));
    expect(new Set(left).size).toBe(1);
    const album = canvas.getByRole("textbox", { name: "Album" }).closest(".library-tools-form")!;
    for (const field of fields)
      expect(field.getBoundingClientRect().right).toBeCloseTo(
        album.getBoundingClientRect().right,
        0,
      );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.discNamesChecked = "passed";
  },
};
