import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { TrackDiscoveryDialog } from "../../../src/components/TrackDiscoveryDialog";
import { Icon } from "../../../src/components/Icon";
import type { DiscoveryTrack } from "../../../src/library/track-discovery";

const meta = { title: "Catalog/TrackDiscovery" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const track = (
  key: string,
  title: string,
  reason: DiscoveryTrack["reasons"][number],
): DiscoveryTrack => ({
  reference: "track:" + key,
  title,
  release: null,
  album_title: "Horizons",
  artist_name: "Les Cartographes",
  duration_ms: 248000,
  number: 1,
  album_total: 1,
  reasons: [reason],
});
const rows = [
  track("north", "Le Nord magnétique", { kind: "credit", name: "Camille Laurent", role: "mix" }),
  track("live", "À l’horizon (en concert)", { kind: "work", title: "À l’horizon" }),
  track("night", "Signal de nuit", { kind: "tempo", seed_bpm: 118, bpm: 116 }),
];

export const FiltersAndQueue: Story = {
  render: () => {
    const [open, setOpen] = createSignal(false);
    const [queue, setQueue] = createSignal("");
    const [suggestions, setSuggestions] = createSignal(rows);
    let retryRequired = true;
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}>
          Découvrir depuis ce titre
        </button>
        <output aria-label="File de test">{queue()}</output>
        <Show when={open()}>
          <TrackDiscoveryDialog
            title="À l’horizon"
            subtitle="Les Cartographes · Horizons"
            release={null}
            rows={suggestions()}
            artwork={() => (
              <span class="track-discovery-cover">
                <Icon name="disc" />
              </span>
            )}
            busy={false}
            error=""
            appendReason=""
            onRetry={() => {
              setSuggestions(rows.slice(1).reverse());
              retryRequired = false;
            }}
            onClose={() => setOpen(false)}
            onAppend={async (references) => {
              if (retryRequired) throw Error("Les suggestions ont changé.");
              setQueue(references.join(","));
              return references.length;
            }}
          />
        </Show>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = canvas.getByRole("button", { name: "Découvrir depuis ce titre" });
    await userEvent.click(opener);
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Découvrir depuis ce titre",
    });
    const view = within(dialog);
    await userEvent.click(view.getByRole("button", { name: "Ajouter 2 titres à la file" }));
    await userEvent.click(await view.findByRole("button", { name: "Actualiser les suggestions" }));
    expect(view.getByRole("checkbox", { name: "Sélectionner Signal de nuit" })).not.toBeChecked();
    expect(
      view.getByRole("checkbox", { name: "Sélectionner À l’horizon (en concert)" }),
    ).toBeChecked();
    await userEvent.click(view.getByRole("button", { name: "Tempo proche" }));
    expect(view.queryByText("À l’horizon (en concert)")).toBeNull();
    await userEvent.click(view.getByRole("checkbox", { name: "Sélectionner Signal de nuit" }));
    await userEvent.click(view.getByRole("button", { name: "Ajouter 1 titre à la file" }));
    expect(canvasElement.querySelector("output")).toHaveTextContent("track:night");
    expect(view.getByRole("checkbox", { name: "Sélectionner Signal de nuit" })).toBeDisabled();
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth + 1);
    canvasElement.dataset.trackDiscoveryChecked = "passed";
  },
};
