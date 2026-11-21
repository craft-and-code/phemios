import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ExcludedAlbumTracksView } from "../../../src/components/ExcludedAlbumTracksView";
import { AlbumTrackCheckbox } from "../../../src/components/AlbumTrackCheckbox";
import type { CatalogTrack } from "../../../src/library/track-page";
const track: CatalogTrack = {
  reference: "track:one",
  title: "Excluded track",
  release: "release:album",
  album_title: "Example album",
  duration_ms: 160000,
  disc_no: 1,
  track_no: 1,
  album_position: 1,
  analyses: [],
  analysis_available: false,
  spectrum_available: false,
};
const meta = {
  title: "Settings/ExcludedTracks",
  component: ExcludedAlbumTracksView,
  args: {
    source: "server",
    sources: ["local", "server"],
    connected: true,
    rows: [track],
    total: 1,
    offset: 0,
    pending: false,
    error: "",
    onSource: () => {},
    onRefresh: () => {},
    onOffset: () => {},
    inclusion: (row) => <AlbumTrackCheckbox title={row.title} hidden onToggle={() => {}} />,
  },
} satisfies Meta<typeof ExcludedAlbumTracksView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Manage: Story = {
  render: (args) => {
    const [rows, setRows] = createSignal(args.rows),
      [source, setSource] = createSignal(args.source),
      [saved, setSaved] = createSignal("");
    return (
      <>
        <ExcludedAlbumTracksView
          {...args}
          rows={rows()}
          total={rows().length}
          source={source()}
          onSource={setSource}
          inclusion={(row) => (
            <AlbumTrackCheckbox
              hidden
              title={row.title}
              onToggle={() => {
                setSaved(row.reference);
                setRows([]);
              }}
            />
          )}
        />
        <output aria-label="Réinclusion confirmée">{saved()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("link", { name: "Excluded track" })).toHaveAttribute(
      "href",
      "#/track/track%3Aone",
    );
    expect(c.getByRole("link", { name: "Example album" })).toHaveAttribute(
      "href",
      "#/album/release%3Aalbum",
    );
    expect(c.getByRole("button", { name: "Serveur" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(c.getByRole("button", { name: "Local" }));
    expect(c.getByRole("button", { name: "Local" })).toHaveAttribute("aria-pressed", "true");
    const checkbox = c.getByRole("checkbox", {
      name: "Inclure Excluded track dans la lecture de l’album",
    });
    expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    expect(c.getByLabelText("Réinclusion confirmée")).toHaveTextContent("track:one");
    expect(c.queryByRole("link", { name: "Excluded track" })).toBeNull();
    expect(c.getByText("Aucune piste exclue dans cette bibliothèque.")).toBeVisible();
    canvasElement.dataset.excludedTracksChecked = "passed";
  },
};
export const Loading: Story = { args: { pending: true } };
export const Empty: Story = { args: { rows: [], total: 0 } };
export const Failure: Story = { args: { error: "Fictional server unavailable" } };
export const Disconnected: Story = { args: { connected: false } };

export const LongNames: Story = {
  args: {
    rows: [
      {
        ...track,
        title:
          "A very long excluded track title repeated across the available space without enlarging the checkbox indefinitely",
        album_title:
          "An equally long album name with additional edition information and a subtitle that fills several lines on a narrow display",
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const label = canvasElement.querySelector(".album-track-include")!;
    await waitFor(() => {
      const box = label.getBoundingClientRect(),
        row = label.closest(".track-heading")!.getBoundingClientRect();
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
      expect(Math.abs(box.height - row.height)).toBeLessThan(1);
      expect(row.height).toBeLessThan(150);
    });
    const album = canvasElement.querySelector(".excluded-track-album")!;
    expect(album).toHaveAttribute("title", album.textContent);
    canvasElement.dataset.excludedTracksChecked = "passed";
  },
};
