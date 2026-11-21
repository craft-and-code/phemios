import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import {
  TrackDiscoveryDialog,
  TrackDiscoveryLink,
} from "../../../src/components/TrackDiscoveryDialog";
import { DetailTitle } from "../../../src/components/DetailTitle";
import { RelationsEntry } from "../../../src/components/RelationsEntry";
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
        <TrackDiscoveryLink reference="track:seed" onOpen={() => setOpen(true)} />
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
    const opener = canvas.getByRole("link", { name: "Découvrir depuis cette piste" });
    expect(opener.querySelector("svg")).toBeNull();
    expect(opener).toHaveAttribute("href", "#/track/track%3Aseed?discover=1");
    opener.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Découvrir depuis cette piste",
    });
    const view = within(dialog);
    await userEvent.click(view.getByRole("button", { name: "Ajouter 2 pistes à la file" }));
    await userEvent.click(await view.findByRole("button", { name: "Actualiser les suggestions" }));
    expect(view.getByRole("checkbox", { name: "Sélectionner Signal de nuit" })).not.toBeChecked();
    expect(
      view.getByRole("checkbox", { name: "Sélectionner À l’horizon (en concert)" }),
    ).toBeChecked();
    await userEvent.click(view.getByRole("button", { name: "Tempo proche" }));
    expect(view.queryByText("À l’horizon (en concert)")).toBeNull();
    await userEvent.click(view.getByRole("checkbox", { name: "Sélectionner Signal de nuit" }));
    await userEvent.click(view.getByRole("button", { name: "Ajouter 1 piste à la file" }));
    expect(canvasElement.querySelector("output")).toHaveTextContent("track:night");
    expect(view.getByRole("checkbox", { name: "Sélectionner Signal de nuit" })).toBeDisabled();
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth + 1);
    await userEvent.click(view.getByRole("button", { name: "Fermer" }));
    expect(opener).toHaveFocus();
    canvasElement.dataset.trackDiscoveryChecked = "passed";
  },
};

export const AlignedHeaderLinks: Story = {
  render: () => (
    <section style={{ "max-width": "36rem" }}>
      <div class="album-hero">
        <div class="detail-hero-text">
          <p class="eyebrow">PISTE</p>
          <DetailTitle title="Horizons">
            <RelationsEntry reference="track:seed" />
            <TrackDiscoveryLink reference="track:seed" onOpen={() => {}} />
            <a class="metadata-link" href="#/recording/recording%3Aseed">
              Ouvrir la fiche Enregistrement
            </a>
          </DetailTitle>
        </div>
      </div>
      <div class="album-hero">
        <div class="detail-hero-text">
          <p class="eyebrow">PISTE</p>
          <DetailTitle title="Les derniers horizons et la traversée des grandes plaines du Nord">
            <RelationsEntry reference="track:long" />
            <TrackDiscoveryLink reference="track:long" onOpen={() => {}} />
            <a class="metadata-link" href="#/recording/recording%3Along">
              Ouvrir la fiche Enregistrement
            </a>
          </DetailTitle>
        </div>
      </div>
      <div class="album-hero">
        <div class="detail-hero-text">
          <p class="eyebrow">COMPILATION</p>
          <DetailTitle title="L’Anthologie des grands thèmes du cinéma et des salles de spectacle">
            <RelationsEntry reference="release:compilation" />
          </DetailTitle>
        </div>
      </div>
    </section>
  ),
  play: ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll(".detail-title")];
    const geometry = rows.map((row) => {
      const title = row.querySelector("h1")!;
      const range = document.createRange();
      range.selectNodeContents(title);
      const lines = [...range.getClientRects()];
      const bounds = row.getBoundingClientRect();
      const links = [...row.querySelectorAll("a")].map((link) => link.getBoundingClientRect());
      for (const link of links) {
        expect(link.left).toBeGreaterThanOrEqual(title.getBoundingClientRect().right - 1);
        expect(link.right).toBeCloseTo(bounds.right, 0);
      }
      expect(links[0]!.top).toBeLessThan(lines[0]!.bottom);
      expect(links[0]!.bottom).toBeGreaterThan(lines[0]!.top);
      return { lines: lines.length, links: links.map((link) => link.top - bounds.top) };
    });
    expect(geometry[1]!.lines).toBeGreaterThan(geometry[0]!.lines);
    expect(geometry[1]!.links).toEqual(geometry[0]!.links);
    expect(geometry[2]!.links[0]).toBeCloseTo(geometry[0]!.links[0]!, 0);
    canvasElement.dataset.detailTitleChecked = "passed";
  },
};

export const NarrowHeaderLinks: Story = {
  ...AlignedHeaderLinks,
  decorators: [
    (Story) => (
      <div style={{ width: "330px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
