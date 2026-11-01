import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal } from "solid-js";
import { AlbumTrackVisibilityButton } from "../../../src/components/AlbumTrackVisibilityButton";
const meta = {
  title: "Actions/AlbumTrackVisibility",
  component: AlbumTrackVisibilityButton,
  args: { hidden: false, onToggle: () => {} },
} satisfies Meta<typeof AlbumTrackVisibilityButton>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Included: Story = {};
export const Hidden: Story = { args: { hidden: true } };
export const Saving: Story = { args: { hidden: true, disabled: true } };
export const Reversible: Story = {
  render: () => {
    const [hidden, setHidden] = createSignal(false);
    return (
      <section style={{ width: "650px", padding: "24px" }}>
        <h2>Album · Example</h2>
        <ol class="track-list">
          <li class="track-row" classList={{ "track-row-album-hidden": hidden() }}>
            <div class="track-main-row">
              <div class="track-heading">
                <span class="track-number">1.</span>
                <span class="track-title">Example track</span>
                <small>4:32</small>
                <div class="track-actions">
                  <AlbumTrackVisibilityButton
                    hidden={hidden()}
                    onToggle={() => setHidden(!hidden())}
                  />
                  <button class="icon-button quiet" aria-label="Lire ce titre">
                    ▶
                  </button>
                </div>
              </div>
            </div>
          </li>
        </ol>
        <p class="muted">La lecture directe du titre reste disponible.</p>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Masquer cette piste pour la lecture de l’album" }),
    );
    const restore = canvas.getByRole("button", {
      name: "Réintégrer cette piste à la lecture de l’album",
    });
    expect(restore).toHaveAttribute("aria-pressed", "true");
    expect(canvas.getByRole("button", { name: "Lire ce titre" })).toBeEnabled();
    await userEvent.click(restore);
    expect(
      canvas.getByRole("button", { name: "Masquer cette piste pour la lecture de l’album" }),
    ).toHaveAttribute("aria-pressed", "false");
  },
};
