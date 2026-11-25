import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { AlbumTrackTotals } from "../../../src/components/AlbumTrackTotals";
import { DownloadButton } from "../../../src/components/DownloadButton";
import { AlbumTrackCheckbox } from "../../../src/components/AlbumTrackCheckbox";
import type { AlbumTrack } from "../../../src/library/album-tracks";
const tracks: AlbumTrack[] = [60000, 120000, 180000].map((duration, index) => ({
  reference: `track:fixture-${index}`,
  title: `Piste ${index + 1}`,
  duration_ms: duration,
  disc_no: index < 2 ? 1 : 2,
  track_no: index + 1,
  album_position: index + 1,
  analysis_available: false,
  spectrum_available: false,
  analyses: [],
  source_file: { id: index < 2 ? 1 : 2, bytes: (index < 2 ? 8 : 2) * 1_000_000 },
}));
const storage = {
  total_bytes: 10 * 1_000_000,
  discs: [
    { disc: 1, bytes: 8 * 1_000_000 },
    { disc: 2, bytes: 2 * 1_000_000 },
  ],
};
function Scene(props: { legacy?: boolean }) {
  const [excluded, setExcluded] = createSignal<string[]>([]);
  const [disc, setDisc] = createSignal<number | undefined>();
  return (
    <section class="album-page album-tracks">
      <div class="section-heading">
        <div class="album-track-summary">
          <h2>Pistes</h2>
          <AlbumTrackTotals
            tracks={props.legacy ? tracks.map(({ source_file: _source, ...row }) => row) : tracks}
            storage={storage}
            disc={disc()}
            excluded={(reference) => excluded().includes(reference)}
          />
        </div>
        <div class="detail-export-actions">
          <DownloadButton label="Télécharger les analyses" onClick={async () => true} />
        </div>
      </div>
      <section class="album-disc">
        <ol class="track-list">
          <For each={tracks}>
            {(track) => (
              <li class="track-row">
                <div class="track-heading">
                  <AlbumTrackCheckbox
                    title={track.title}
                    hidden={excluded().includes(track.reference)}
                    onToggle={() =>
                      setExcluded((old) =>
                        old.includes(track.reference)
                          ? old.filter((ref) => ref !== track.reference)
                          : [...old, track.reference],
                      )
                    }
                  />
                  <div class="track-heading-content">{track.title}</div>
                </div>
              </li>
            )}
          </For>
        </ol>
      </section>
      <button onClick={() => setDisc(disc() ? undefined : 1)}>Afficher le CD 1</button>
    </section>
  );
}
const meta = {
  title: "Catalog/AlbumTrackTotals",
  component: Scene,
  render: (args) => <Scene {...args} />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Exclusions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fullDuration = canvas.getByLabelText("Durée totale");
    const fullSize = canvas.getByLabelText("Poids total");
    expect(fullDuration).toHaveTextContent("6:00");
    expect(fullSize).toHaveTextContent("10,0 Mo");
    const boxes = canvas.getAllByRole("checkbox");
    await userEvent.click(boxes[0]!);
    expect(canvas.getByLabelText("Durée des pistes incluses")).toHaveTextContent("5:00");
    expect(canvas.getByLabelText("Poids des pistes incluses")).toHaveTextContent("10,0 Mo");
    await userEvent.click(boxes[1]!);
    expect(canvas.getByLabelText("Durée des pistes incluses")).toHaveTextContent("3:00");
    expect(canvas.getByLabelText("Poids des pistes incluses")).toHaveTextContent("2,0 Mo");
    await userEvent.click(canvas.getByRole("button", { name: "Afficher le CD 1" }));
    expect(canvas.getByLabelText("CD 1")).toHaveTextContent("3:00");
    expect(canvas.getByLabelText("Poids · CD 1")).toHaveTextContent("8,0 Mo");
    expect(canvas.getByLabelText("CD 1 · pistes incluses")).toHaveTextContent("0:00");
    await userEvent.click(boxes[2]!);
    expect(canvas.getByLabelText("Durée des pistes incluses")).toHaveTextContent("0:00");
    expect(canvas.getByLabelText("Poids des pistes incluses")).toHaveTextContent("0 o");
    expect(fullDuration).toHaveTextContent("6:00");
    expect(fullSize).toHaveTextContent("10,0 Mo");
    await userEvent.click(boxes[2]!);
    expect(canvas.getByLabelText("Durée des pistes incluses")).toHaveTextContent("3:00");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.albumTotalsChecked = "passed";
  },
};
export const Legacy: Story = {
  args: { legacy: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole("checkbox")[0]!);
    expect(canvas.getByLabelText("Poids des pistes incluses")).toHaveTextContent("Inconnu");
    expect(canvas.getByLabelText("Durée des pistes incluses")).toHaveTextContent("5:00");
    canvasElement.dataset.legacyTotalsChecked = "passed";
  },
};

export const CompactSpacing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvasElement.querySelector(".track-row")!;
    const before = first.getBoundingClientRect().top;
    const title = canvas.getByRole("heading", { name: "Pistes" });
    const actions = canvasElement.querySelector(".detail-export-actions")!;
    const titleTop = title.getBoundingClientRect().top;
    const actionsTop = actions.getBoundingClientRect().top;
    expect(canvas.getByLabelText("Durée des pistes incluses")).not.toBeVisible();
    await userEvent.click(canvas.getAllByRole("checkbox")[0]!);
    const values = canvasElement
      .querySelector(".album-track-included-row")!
      .getBoundingClientRect();
    const after = first.getBoundingClientRect().top;
    expect(after - values.bottom).toBeGreaterThanOrEqual(0);
    if (window.innerWidth >= 800) expect(after - values.bottom).toBeLessThanOrEqual(12);
    const heading = canvasElement.querySelector(".section-heading")!.getBoundingClientRect();
    expect(after - heading.bottom).toBeLessThanOrEqual(4);
    expect(Math.abs(after - before)).toBeLessThan(1);
    expect(title.getBoundingClientRect().top).toBe(titleTop);
    expect(actions.getBoundingClientRect().top).toBe(actionsTop);
    expect(canvas.getByLabelText("Durée des pistes incluses")).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.albumSpacingChecked = "passed";
  },
};
