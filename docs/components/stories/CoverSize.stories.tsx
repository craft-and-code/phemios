import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, userEvent, within } from "storybook/test";
import { CoverSize } from "../../../src/components/CoverSize";
import { controlledValue } from "../fixtures/controlled";
import { t } from "../../../src/i18n";
import { createSignal } from "solid-js";
import { CoverSizeSettings } from "../../../src/components/CoverSizeSettings";
import { LibraryCoverSize } from "../../../src/components/LibraryCoverSize";
import {
  createCoverSizing,
  defaultCoverSizes,
  type CoverSizes,
} from "../../../src/library/cover-sizing";

const meta = {
  title: "Controls/CoverSize",
  component: CoverSize,
  args: { onChange: () => {}, value: 150, disabled: false },
  argTypes: {
    value: { control: { type: "range", min: 100, max: 280, step: 10 } },
    disabled: { control: "boolean" },
    onChange: { control: false },
  },
  render: (args) => {
    const [value, change] = controlledValue(() => args.value);
    return (
      <>
        <div class="component-size">
          <CoverSize {...args} value={value()} onChange={change} />
        </div>
        <output class="component-readout">{value()} px</output>
      </>
    );
  },
  parameters: {
    docs: {
      description: {
        component:
          "The real artwork-size control. Its selected value is local to this story; double-click restores 150 px.",
      },
    },
  },
} satisfies Meta<typeof CoverSize>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {};
export const DisabledInCoverFlow: Story = { args: { disabled: true } };
export const DoubleClickReset: Story = {
  args: { value: 260 },
  play: async ({ canvasElement }) => {
    const slider = within(canvasElement).getByRole("slider", { name: t("Taille des pochettes") });
    await userEvent.dblClick(slider);
    await expect(slider).toHaveValue("150");
  },
};

export const IconReset: Story = {
  args: { value: 260 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reset = canvas.getByRole("button", {
      name: t("Taille des pochettes · double-clic pour réinitialiser"),
    });
    const slider = canvas.getByRole("slider", { name: t("Taille des pochettes") });
    await userEvent.click(reset);
    await expect(slider).toHaveValue("260");
    await userEvent.dblClick(reset);
    await expect(slider).toHaveValue("150");
    await expect(canvasElement.querySelector(".cover-size-control output")).toHaveTextContent(
      "150 px",
    );
  },
};

export const KeyboardReset: Story = {
  args: { value: 280 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reset = canvas.getByRole("button", {
      name: t("Taille des pochettes · double-clic pour réinitialiser"),
    });
    reset.focus();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("slider", { name: t("Taille des pochettes") })).toHaveValue(
      "150",
    );
  },
};
export const DisabledReset: Story = {
  args: { value: 260, disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reset = canvas.getByRole("button", {
      name: t("Taille des pochettes · double-clic pour réinitialiser"),
    });
    await expect(reset).toBeDisabled();
    await userEvent.dblClick(reset);
    await expect(canvas.getByRole("slider", { name: t("Taille des pochettes") })).toBeDisabled();
    await expect(canvas.getByRole("slider", { name: t("Taille des pochettes") })).toHaveValue(
      "260",
    );
  },
};

export const AccountDefaultReset: Story = {
  args: { value: 240, resetValue: 190 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.dblClick(
      canvas.getByRole("button", {
        name: t("Taille des pochettes · double-clic pour réinitialiser"),
      }),
    );
    await expect(canvas.getByRole("slider", { name: t("Taille des pochettes") })).toHaveValue(
      "190",
    );
  },
};

export const RestingIconColor: Story = {
  render: (args) => (
    <div>
      <CoverSize {...args} />
      <button class="icon-button quiet" aria-label="Reference action">
        Action
      </button>
    </div>
  ),
  play: ({ canvasElement }) => {
    const reset = canvasElement.querySelector(".cover-size-reset")!;
    const reference = canvasElement.querySelector(".icon-button")!;
    expect(getComputedStyle(reset).color).toBe(getComputedStyle(reference).color);
  },
};

export const SynchronizedPreferences: Story = {
  render: () => {
    const [saved, setSaved] = createSignal(defaultCoverSizes);
    const save = (patch: Partial<CoverSizes>) => setSaved((current) => ({ ...current, ...patch }));
    const library = createCoverSizing(saved, save);
    const preferences = createCoverSizing(saved, save);
    return (
      <>
        <section aria-label="Vues de la bibliothèque" class="settings-card">
          <p>Albums</p>
          <LibraryCoverSize preferences={library} section="albums" label="Taille dans Albums" />
          <p>Collections</p>
          <LibraryCoverSize
            preferences={library}
            section="collections"
            label="Taille dans Collections"
          />
        </section>
        <section id="settings-panel">
          <div class="settings-card">
            <h2>Affichage de la bibliothèque</h2>
            <CoverSizeSettings preferences={preferences} />
          </div>
        </section>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole("checkbox", {
      name: "Synchroniser la taille des pochettes entre les vues",
    });
    const settings = within(canvas.getByRole("group", { name: "Taille des pochettes" }));
    const slider = (name: string) => settings.getByRole("slider", { name });
    const albums = canvas.getByRole("slider", { name: "Taille dans Albums" });
    const collections = canvas.getByRole("slider", { name: "Taille dans Collections" });
    const change = (control: HTMLElement, value: string) => {
      fireEvent.input(control, { target: { value } });
      fireEvent.change(control);
    };

    expect(checkbox).toBeChecked();
    expect(settings.getAllByRole("slider")).toHaveLength(1);
    fireEvent.input(albums, { target: { value: "220" } });
    expect(collections).toHaveValue("220");
    expect(slider("Taille générale des pochettes")).toHaveValue("150");
    fireEvent.change(albums);
    expect(slider("Taille générale des pochettes")).toHaveValue("220");
    change(slider("Taille générale des pochettes"), "190");
    expect(albums).toHaveValue("190");
    expect(collections).toHaveValue("190");

    checkbox.focus();
    await userEvent.keyboard(" ");
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveFocus();
    expect(settings.getAllByRole("slider")).toHaveLength(10);
    const labels = [
      "Albums",
      "Genres",
      "Compositeurs",
      "Compilations",
      "Coffrets",
      "Favoris",
      "Notes",
      "Étiquettes",
      "Collections",
    ];
    const controls = labels.map((label) => slider(`Taille des pochettes · ${label}`));
    expect(settings.getAllByRole("slider").slice(1)).toEqual(controls);
    controls.forEach((control) => expect(control).toHaveValue("190"));
    change(slider("Taille des pochettes · Collections"), "130");
    expect(collections).toHaveValue("130");
    expect(albums).toHaveValue("190");
    change(albums, "250");
    expect(slider("Taille des pochettes · Albums")).toHaveValue("250");
    change(slider("Taille par défaut des pochettes"), "170");
    expect(albums).toHaveValue("250");
    expect(collections).toHaveValue("130");
    expect(slider("Taille des pochettes · Étiquettes")).toHaveValue("170");

    await userEvent.click(checkbox);
    expect(settings.getAllByRole("slider")).toHaveLength(1);
    expect(albums).toHaveValue("170");
    expect(collections).toHaveValue("170");
    await userEvent.click(checkbox);
    expect(albums).toHaveValue("250");
    expect(collections).toHaveValue("130");
    const reset = settings.getByRole("button", {
      name: "Réinitialiser · Taille des pochettes · Albums",
    });
    reset.focus();
    await userEvent.keyboard("{Enter}");
    expect(albums).toHaveValue("170");

    for (const row of canvasElement.querySelectorAll(".cover-size-setting")) {
      const bounds = row.getBoundingClientRect();
      const caption = row.firstElementChild!.getBoundingClientRect();
      const control = row.lastElementChild!.getBoundingClientRect();
      expect(caption.right).toBeLessThanOrEqual(control.left);
      expect(control.right).toBeLessThanOrEqual(bounds.right + 1);
    }
    canvasElement.dataset.coverSyncChecked = "passed";
  },
};

export const SynchronizedPreferencesNarrow: Story = {
  ...SynchronizedPreferences,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const CustomizedMenuOrder: Story = {
  render: () => (
    <CoverSizeSettings
      preferences={createCoverSizing(
        () => ({ ...defaultCoverSizes, coverSizesLinked: false }),
        () => {},
      )}
      menuOrder={[
        "artists",
        "composers",
        "albums",
        "tracks",
        "genres",
        "boxsets",
        "compilations",
        "collections",
        "tags",
        "favourites",
        "rated",
      ]}
      menuLabel={(view) =>
        ({
          composers: "Compositeurs",
          albums: "Mes disques",
          genres: "Genres",
          boxsets: "Coffrets",
          compilations: "Compilations",
          collections: "Collections",
          tags: "Étiquettes",
          favourites: "Favoris",
          rated: "Notes",
        })[view]
      }
    />
  ),
  play: ({ canvasElement }) => {
    const controls = within(canvasElement).getAllByRole("slider");
    expect(controls.map((control) => control.getAttribute("aria-label"))).toEqual([
      "Taille par défaut des pochettes",
      ...[
        "Compositeurs",
        "Mes disques",
        "Genres",
        "Coffrets",
        "Compilations",
        "Collections",
        "Étiquettes",
        "Favoris",
        "Notes",
      ].map((label) => `Taille des pochettes · ${label}`),
    ]);
    canvasElement.dataset.customCoverOrderChecked = "passed";
  },
};
