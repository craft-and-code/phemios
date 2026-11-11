import { createSignal } from "solid-js";
import { RadioQueuePickerView } from "../../../src/components/RadioQueuePickerView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { CollectionEditorDialog } from "../../../src/components/CollectionEditorDialog";
import { CollectionEditView } from "../../../src/components/CollectionEditView";
import { CollectionModeView } from "../../../src/components/CollectionModeView";
import { ManualCollectionView } from "../../../src/components/ManualCollectionView";
import { QueueAddView } from "../../../src/components/QueueAddView";
const meta = {
  title: "Collections/EmptyEditor",
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Manual: Story = {
  render: () => (
    <CollectionEditorDialog busy={false} onClose={() => {}}>
      <CollectionEditView
        name="Evening"
        expression=""
        kind="manual"
        busy={false}
        error=""
        onName={() => {}}
        onExpression={() => {}}
        onSave={() => {}}
        onClose={() => {}}
        mode={
          <CollectionModeView
            name="Evening"
            kind="manual"
            canRestore={false}
            editing
            disabled={false}
            busy={false}
            error=""
            onFreeze={() => {}}
            onRestore={() => {}}
          />
        }
      >
        <ManualCollectionView
          name="Evening"
          heading={false}
          members={[]}
          total={0}
          offset={0}
          busy={false}
          loading={false}
          error=""
          onRemove={() => {}}
          onOffset={() => {}}
          onRefresh={() => {}}
          onClose={() => {}}
        >
          <QueueAddView
            title="Ajouter au contenu"
            category="all"
            query=""
            rows={[]}
            loading={false}
            pending=""
            added=""
            error=""
            more={false}
            offset={0}
            origins={false}
            image={() => undefined}
            disabled={() => ""}
            onQuery={() => {}}
            onCategory={() => {}}
            onOffset={() => {}}
            onAdd={() => {}}
            onRefresh={() => {}}
            onCancel={() => {}}
          />
        </ManualCollectionView>
      </CollectionEditView>
    </CollectionEditorDialog>
  ),
  play: ({ canvasElement }) => {
    const dialog = within(document.body).getByRole("dialog"),
      c = within(dialog);
    const name = c.getByRole("textbox", { name: "Nom de la collection" }),
      mode = dialog.querySelector(".collection-mode")!;
    expect(name.getBoundingClientRect().top).toBeGreaterThan(
      mode.getBoundingClientRect().bottom + 6,
    );
    const form = dialog.querySelector(".collection-editor-body > form")!;
    expect(
      Math.abs(name.getBoundingClientRect().width - form.getBoundingClientRect().width),
    ).toBeLessThan(2);
    const footer = dialog.querySelector(".collection-editor-footer")!,
      body = dialog.querySelector(".collection-editor-body")!;
    expect(footer.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      body.getBoundingClientRect().bottom,
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const panel = dialog.querySelector(".queue-add-panel")!,
      commands = panel.querySelector(".queue-add-footer")!;
    expect(commands.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      panel.getBoundingClientRect().bottom,
    );
    const columns = dialog.querySelector(".manual-collection-layout")!;
    const saved = columns.querySelector(":scope > section")!;
    expect(panel.getBoundingClientRect().height).toBeGreaterThan(300);
    expect(
      Math.abs(panel.getBoundingClientRect().height - saved.getBoundingClientRect().height),
    ).toBeLessThan(2);
    canvasElement.dataset.emptyCollectionChecked = "passed";
  },
};

export const StoredArtwork: Story = {
  render: () => {
    const image =
      "data:image/svg+xml," +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#a1c75d"/></svg>',
      );
    return (
      <ManualCollectionView
        name="Artwork"
        members={[
          {
            reference: "track:one",
            title: "Example track",
            detail: "Horizons",
            available: true,
            release: "release:one",
          },
        ]}
        total={1}
        offset={0}
        busy={false}
        loading={false}
        error=""
        onRemove={() => {}}
        onOffset={() => {}}
        onRefresh={() => {}}
        onClose={() => {}}
        image={() => image}
      >
        <div>Shared picker space</div>
      </ManualCollectionView>
    );
  },
  play: async ({ canvasElement }) => {
    const image = canvasElement.querySelector(".manual-collection-members img") as HTMLImageElement;
    expect(image).not.toBeNull();
    expect(image.getAttribute("src")).toMatch(/^data:image/);
    const box = image.getBoundingClientRect(),
      parent = image.parentElement!.getBoundingClientRect();
    expect(box.width).toBeGreaterThan(20);
    expect(box.right).toBeLessThanOrEqual(parent.right);
    canvasElement.dataset.storedArtworkChecked = "passed";
  },
};

export const Radios: Story = {
  render: () => {
    const [radios, setRadios] = createSignal(false),
      [added, setAdded] = createSignal(0);
    const station = {
      uuid: "12345678-1234-4234-8234-123456789abc",
      name: "Example Radio",
      country: "France",
      tags: "rock",
      codec: "MP3",
      bitrate: 128,
    };
    return (
      <ManualCollectionView
        name="Evening"
        members={[
          {
            reference: `radio:@phemios/local/${station.uuid}`,
            title: station.name,
            detail: station.country,
            available: true,
            radio: station,
          },
        ]}
        total={1}
        offset={0}
        busy={false}
        loading={false}
        error=""
        onRemove={() => {}}
        onOffset={() => {}}
        onRefresh={() => {}}
        onClose={() => {}}
      >
        <QueueAddView
          title="Ajouter au contenu"
          category="all"
          query=""
          rows={[]}
          loading={false}
          pending=""
          added=""
          error=""
          more={false}
          offset={0}
          origins={false}
          image={() => undefined}
          disabled={() => ""}
          onQuery={() => {}}
          onCategory={() => setRadios(false)}
          onRadios={() => setRadios(true)}
          radiosSelected={radios()}
          onOffset={() => {}}
          onAdd={() => {}}
          onRefresh={() => {}}
          onCancel={() => {}}
          radioContent={
            <RadioQueuePickerView
              embedded
              scope={station}
              disabled={false}
              onAppend={async () => {
                setAdded((n) => n + 1);
                return 1;
              }}
              query=""
              onQuery={() => {}}
              onSearch={() => {}}
              loading={false}
              error=""
              result={{ stations: [station], more: false }}
              offset={0}
              onOffset={() => {}}
            />
          }
        />
        <output hidden aria-label="Radios ajoutées">
          {added()}
        </output>
      </ManualCollectionView>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: /^Radios$/ }));
    expect(c.getByRole("searchbox", { name: "Rechercher une radio" })).toHaveFocus();
    const radio = canvasElement.querySelector<HTMLElement>(".radio-queue-picker-row")!;
    await userEvent.click(within(radio).getByRole("button"));
    expect(c.getByLabelText("Radios ajoutées")).toHaveTextContent("1");
    const results = radio.parentElement!,
      box = results.getBoundingClientRect();
    expect(box.right - radio.getBoundingClientRect().right).toBeGreaterThan(14);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    const panel = canvasElement.querySelector(".queue-add-panel")!.getBoundingClientRect();
    const layout = canvasElement
      .querySelector(".manual-collection-layout")!
      .getBoundingClientRect();
    expect(panel.left).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(layout.right + 1);
    await waitFor(() => {
      const tab = c.getByRole("button", { name: /^Radios$/ }).getBoundingClientRect();
      const strip = canvasElement.querySelector(".queue-add-categories")!.getBoundingClientRect();
      expect(tab.right).toBeLessThanOrEqual(strip.right + 1);
      expect(tab.left).toBeGreaterThanOrEqual(strip.left - 1);
    });
    canvasElement.dataset.manualRadioChecked = "passed";
  },
};
