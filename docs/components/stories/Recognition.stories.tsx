import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { RecognitionButton } from "../../../src/components/RecognitionButton";
import { CatalogSearch } from "../../../src/components/CatalogSearch";
import { RecognitionPage } from "../../../src/views/RecognitionPage";
import type { RecognitionState } from "../../../src/library/track-recognition";

function Scene(props: { disabled?: boolean }) {
  const [state, setState] = createSignal<RecognitionState>({ kind: "idle" });
  const [query, setQuery] = createSignal("");
  const start = () => setState({ kind: "listening" });
  const result = () =>
    setState({
      kind: "result",
      track: {
        status: "match",
        title: "Au-delà des collines et de la forêt",
        artist: "Camille Laurent",
        appleMusic: "https://music.apple.com/fr/song/12345",
        isrc: null,
        artwork: null,
      },
      albums: [{ reference: "release:@phemios/local/foret", label: "La forêt" }],
    });
  return (
    <>
      <div class="topbar">
        <RecognitionButton disabled={!!props.disabled} onStart={start} />
        <a class="wordmark" href="#/home">
          Phémios
        </a>
        <CatalogSearch value={query()} onInput={setQuery} />
      </div>
      <RecognitionPage
        state={state()}
        available={!props.disabled}
        onStart={start}
        onCancel={() => setState({ kind: "idle" })}
      />
      <button type="button" onClick={result}>
        Simuler un résultat
      </button>
    </>
  );
}
const meta = { title: "Library/Identification", component: Scene } satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Recognition: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Identifier un morceau" });
    const search = canvas.getByRole("search");
    const a = button.getBoundingClientRect(),
      b = search.getBoundingClientRect();
    expect(a.right).toBeLessThan(b.left);
    expect(Math.abs((a.top + a.bottom - b.top - b.bottom) / 2)).toBeLessThan(1);
    await userEvent.click(button);
    const cancel = canvas.getByRole("button", { name: "Annuler" });
    expect(cancel).toHaveFocus();
    await userEvent.click(cancel);
    expect(canvas.getByRole("heading", { name: "Identifier un morceau" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Simuler un résultat" }));
    expect(canvas.getByRole("link", { name: "Ouvrir l’album" })).toHaveAttribute(
      "href",
      "#/album/release%3A%40phemios%2Flocal%2Fforet",
    );
    expect(canvas.getByRole("link", { name: "Voir sur Apple Music" })).toHaveAttribute(
      "href",
      "https://music.apple.com/fr/song/12345",
    );
    canvasElement.dataset.recognitionChecked = "passed";
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Identifier un morceau" });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(canvas.queryByRole("button", { name: "Annuler" })).toBeNull();
    expect(
      canvas.getByText("L’identification des morceaux est temporairement désactivée."),
    ).toBeVisible();
    canvasElement.dataset.recognitionChecked = "passed";
  },
};
