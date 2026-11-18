import { createSignal, For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { Icon } from "../../../src/components/Icon";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { ResultCount } from "../../../src/components/ResultCount";
import "./touch-album-actions.css";

const albums = [
  { title: "Les heures bleues", credit: "Camille Laurent", year: 2022, hue: 192 },
  { title: "Fragments de nuit", credit: "Alice Bernard · Jules Morin", year: 2024, hue: 288 },
  {
    title: "Au-delà des collines et de la forêt",
    credit: "Éléonore Delmas · Gabriel Aubry · Léonie Fontaine · Noé Petit",
    year: 2025,
    hue: 155,
  },
];

function Catalogue(props: { mobile?: boolean; grid?: boolean }) {
  const [playing, setPlaying] = createSignal<string>();
  return (
    <section
      class="touch-album-demo"
      classList={{ "density-compact": !props.grid, "touch-album-mobile": props.mobile }}
    >
      <h2>{props.grid ? "Compositeurs" : "Albums"}</h2>
      <div class="album-grid">
        <For each={albums}>
          {(album) => {
            const [later, setLater] = createSignal(false);
            const reference = `release:${album.year}`;
            const controls = (
              <>
                <ListenLaterButtonView
                  title={album.title}
                  selected={later()}
                  onToggle={async () => {
                    setLater(!later());
                  }}
                />
                <QueueAppendView
                  reference={reference}
                  title={album.title}
                  class="cover-play play-action cover-queue-append"
                  onAppend={async () => 1}
                />
                <CoverPlayView
                  reference={reference}
                  title={album.title}
                  action={playing() === reference ? "pause" : "play"}
                  onPlay={async () => {
                    setPlaying(playing() === reference ? undefined : reference);
                  }}
                />
              </>
            );
            return (
              <AlbumCardView
                href={`#album-${album.year}`}
                title={album.title}
                year={props.grid ? album.year : `${album.year} · FLAC · 44,1 kHz / 16 bits`}
                composerCredit={album.credit}
                audioFormat={props.grid ? "FLAC · 44,1 kHz / 16 bits" : undefined}
                artwork={
                  <div
                    class="artwork story-album-cover"
                    style={{ "--cover-hue": album.hue }}
                    role="img"
                    aria-label={`Pochette : ${album.title}`}
                  >
                    <span>{album.title}</span>
                  </div>
                }
                actions={props.grid ? controls : undefined}
                details={props.grid ? undefined : <div class="story-row-actions">{controls}</div>}
              />
            );
          }}
        </For>
      </div>
    </section>
  );
}

const meta = { title: "Data/TouchAlbumActions", render: () => <Catalogue /> } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const checkRow: NonNullable<Story["play"]> = async ({ canvasElement }) => {
  for (const row of canvasElement.querySelectorAll(".album-card")) {
    const cover = row.querySelector(".album-cover")!;
    const group = row.querySelector(".story-row-actions")!;
    const buttons = [...group.querySelectorAll("button")];
    expect(cover.querySelectorAll("button")).toHaveLength(0);
    expect(row.querySelector(".album-year")).toHaveTextContent(/20\d{2} · FLAC/);
    expect(row.querySelector(".album-audio-format")).toBeNull();
    expect(buttons).toHaveLength(3);
    expect(group.getBoundingClientRect().left).toBeGreaterThan(cover.getBoundingClientRect().right);
    expect(group.getBoundingClientRect().right).toBeLessThan(row.getBoundingClientRect().right);
    const bounds = buttons.map((button) => button.getBoundingClientRect());
    if (getComputedStyle(group).gridTemplateRows.split(" ").length === 1) {
      expect(bounds.every((rect) => Math.abs(rect.top - bounds[0]!.top) <= 1)).toBe(true);
    }
    for (const [index, button] of buttons.entries()) {
      expect(getComputedStyle(button).opacity).toBe("1");
      const rect = bounds[index]!;
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeGreaterThanOrEqual(44);
      for (const other of bounds.slice(index + 1)) {
        expect(rect.right <= other.left || rect.bottom <= other.top).toBe(true);
      }
    }
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  }
  const first = within(canvasElement.querySelector(".album-card") as HTMLElement);
  await userEvent.click(
    first.getByRole("button", { name: "Ajouter Les heures bleues à À écouter plus tard" }),
  );
  expect(first.getByRole("button", { pressed: true })).toBeVisible();
  await userEvent.click(
    first.getByRole("button", { name: "Retirer Les heures bleues de À écouter plus tard" }),
  );
  await userEvent.click(first.getByRole("button", { name: "Lire Les heures bleues" }));
  expect(first.getByRole("button", { name: "Mettre en pause" })).toBeVisible();
  await userEvent.click(first.getByRole("button", { name: "Mettre en pause" }));
  const play = first.getByRole("button", { name: "Lire Les heures bleues" });
  play.blur();
  await userEvent.unhover(play);
  canvasElement.dataset.touchAlbumChecked = "passed";
};

export const TabletList: Story = { name: "Liste · iPad", play: checkRow };
export const MobileList: Story = {
  name: "Liste · iPhone et Android",
  render: () => <Catalogue mobile />,
  play: checkRow,
};
export const ComposerGrid: Story = {
  name: "Compositeurs · Grille",
  render: () => <Catalogue grid />,
};
export const LabelsHeader: Story = {
  name: "Labels · Compteur",
  render: () => (
    <div class="story-label-header">
      <h2>Labels</h2>
      <div class="label-toolbar">
        <ResultCount value={124} />
        <button class="icon-button" aria-label="Trier par nom" aria-pressed="true">
          <Icon name="alphabet" />
        </button>
        <button class="icon-button" aria-label="Trier par nombre d’albums">
          <Icon name="disc" />
        </button>
        <button class="icon-button" aria-label="Inverser le tri">
          <Icon name="sort" />
        </button>
      </div>
    </div>
  ),
};
