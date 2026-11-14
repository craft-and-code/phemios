import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { MusicBrainzContribution } from "../../../src/components/MusicBrainzContribution";

const meta = { title: "Data/MusicBrainzContribution" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const mbid = "12345678-1234-4234-8234-123456789abc";

export const Album: Story = {
  render: () => {
    const [copied, setCopied] = createSignal("");
    return (
      <>
        <MusicBrainzContribution
          kind="release"
          mbid={mbid}
          title="Horizons"
          credits={[
            { reference: "artist:alex", name: "Alex", role: "keyboard", source: "tags" },
            { reference: "artist:morgan", name: "Morgan", role: "producer", source: "manual" },
          ]}
          onCopy={async (value) => {
            setCopied(value);
          }}
        />
        <output data-testid="copy">{copied()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Contribuer à MusicBrainz" });
    await userEvent.click(trigger);
    const dialog = await within(document.body).findByRole("dialog");
    const panel = within(dialog);
    expect(panel.getByRole("button", { name: "Fermer" })).toHaveFocus();
    expect(panel.getByRole("button", { name: "Copier le brouillon" })).toBeDisabled();
    await userEvent.click(panel.getByRole("checkbox", { name: "Alex — Claviers" }));
    await userEvent.type(panel.getByLabelText("Source de la modification"), "Livret, p. 4");
    expect(panel.getByLabelText("Brouillon de note pour MusicBrainz")).toHaveValue(
      "- Alex — Claviers\nSource : Livret, p. 4",
    );
    await userEvent.click(panel.getByRole("button", { name: "Copier le brouillon" }));
    await panel.findByText("Brouillon copié.");
    expect(canvas.getByTestId("copy")).not.toHaveTextContent("Morgan");
    expect(panel.getByRole("link", { name: "Ouvrir l’éditeur MusicBrainz" })).toHaveAttribute(
      "href",
      `https://musicbrainz.org/release/${mbid}/edit-relationships`,
    );
    expect(dialog.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(panel.getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    canvasElement.dataset.musicbrainzChecked = "passed";
  },
};
