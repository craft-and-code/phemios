import { createSignal, Show } from "solid-js";
import { AlbumDiscFilter } from "../../../src/components/AlbumDiscFilter";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { TrackDurationTotal } from "../../../src/components/TrackDurationTotal";
const meta = {
  title: "Media/TrackDurationTotal",
  component: TrackDurationTotal,
  args: {
    tracks: [
      { reference: "track:one", duration_ms: 3_600_000 },
      { reference: "track:two", duration_ms: 125_000 },
    ],
  },
} satisfies Meta<typeof TrackDurationTotal>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Complete: Story = {
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByLabelText("Durée totale")).toHaveTextContent("1:02:05");
  },
};
export const Incomplete: Story = {
  args: {
    tracks: [
      { reference: "track:one", duration_ms: 125_000 },
      { reference: "track:two", duration_ms: null },
    ],
  },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByLabelText("Durée totale")).toHaveTextContent(
      "2:05 · 1 durée inconnue",
    );
  },
};
export const Unknown: Story = {
  args: { tracks: [{ reference: "track:one", duration_ms: null }] },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByLabelText("Durée totale")).toHaveTextContent("Inconnue");
  },
};

const discTracks = [4_200_000, 4_112_000, 3_825_000, 4_313_000].map((duration_ms, index) => ({
  reference: `track:disc-${index + 1}`,
  duration_ms,
  disc: index + 1,
}));
export const SelectedDisc: Story = {
  render: () => {
    const [disc, select] = createSignal<number | null | undefined>();
    return (
      <>
        <div class="album-track-summary">
          <h2>Pistes</h2>
          <TrackDurationTotal tracks={discTracks} />
          <Show when={disc() !== undefined}>
            <TrackDurationTotal
              label={`CD ${disc()}`}
              tracks={discTracks.filter((row) => row.disc === disc())}
            />
          </Show>
        </div>
        <AlbumDiscFilter
          discs={[1, 2, 3, 4].map((disc) => ({ disc }))}
          value={disc()}
          onChange={select}
          onPlay={() => {}}
          disabled={false}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByLabelText("Durée totale")).toHaveTextContent("4:34:10");
    await userEvent.click(canvas.getByRole("button", { name: "CD 2" }));
    expect(canvas.getByLabelText("CD 2")).toHaveTextContent("1:08:32");
    expect(canvas.getByLabelText("Durée totale")).toHaveTextContent("4:34:10");
    const total = canvas.getByLabelText("Durée totale").getBoundingClientRect();
    const selected = canvas.getByLabelText("CD 2").getBoundingClientRect();
    expect(selected.left).toBeGreaterThan(total.right);
    expect(Math.abs(selected.top - total.top)).toBeLessThan(1);
    await userEvent.click(canvas.getByRole("button", { name: "Tous" }));
    expect(canvas.queryByLabelText("CD 2")).toBeNull();
    expect(canvas.getByLabelText("Durée totale")).toHaveTextContent("4:34:10");
    canvasElement.dataset.discDurationChecked = "passed";
  },
};
export const UnknownDiscDuration: Story = {
  args: { label: "CD 2", tracks: [{ reference: "track:unknown", duration_ms: null }] },
  play: ({ canvasElement }) => {
    expect(within(canvasElement).getByLabelText("CD 2")).toHaveTextContent("Inconnue");
    canvasElement.dataset.discDurationChecked = "passed";
  },
};
