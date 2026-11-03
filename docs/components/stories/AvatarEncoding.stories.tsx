import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { encodeHomeAvatar } from "../../../src/home/avatar";
import { homeAvatarMaximumDataLength } from "../../../src/home/settings";
/** Detailed fictional raster exercises the actual browser decoder/encoder, never an account writer. */
const meta = {
  title: "Home/AvatarEncoding",
  render: () => {
    const [result, setResult] = createSignal(""),
      [error, setError] = createSignal("");
    async function prepare() {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext("2d");
        if (!context) throw Error("Canvas unavailable");
        const pixels = context.createImageData(512, 512);
        let seed = 17;
        for (let i = 0; i < pixels.data.length; i += 4) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          pixels.data[i] = seed & 255;
          pixels.data[i + 1] = (seed >>> 8) & 255;
          pixels.data[i + 2] = (seed >>> 16) & 255;
          pixels.data[i + 3] = 255;
        }
        context.putImageData(pixels, 0, 0);
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (value) => (value ? resolve(value) : reject(Error("PNG unavailable"))),
            "image/png",
          ),
        );
        setResult(
          await encodeHomeAvatar(new File([blob], "fictional-cover.png", { type: "image/png" })),
        );
      } catch (failure) {
        setError(String(failure));
      }
    }
    return (
      <>
        <button onClick={() => void prepare()}>Préparer une pochette détaillée</button>
        <Show when={error()}>
          <p role="alert">{error()}</p>
        </Show>
        <Show when={result()}>
          {(value) => (
            <>
              <img alt="Photo préparée" src={value()} width="96" height="96" />
              <output aria-label="Format préparé">{value().slice(5, value().indexOf(";"))}</output>
              <output aria-label="Taille préparée">{value().length}</output>
            </>
          )}
        </Show>
      </>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const DetailedCover: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Préparer une pochette détaillée" }));
    await waitFor(() => expect(c.getByRole("img", { name: "Photo préparée" })).toBeVisible());
    expect(Number(c.getByLabelText("Taille préparée").textContent)).toBeLessThanOrEqual(
      homeAvatarMaximumDataLength,
    );
    expect(c.queryByRole("alert")).toBeNull();
    canvasElement.dataset.avatarEncodingChecked = "passed";
  },
};
