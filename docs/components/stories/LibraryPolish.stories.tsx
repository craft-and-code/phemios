import { stationLogoBytes } from "../fixtures/station-logo";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { CollectionBrowseHeader } from "../../../src/components/CollectionBrowseHeader";
import { CollectionEditorDialog } from "../../../src/components/CollectionEditorDialog";
import { CollectionEditView } from "../../../src/components/CollectionEditView";
import { SearchPlaylistRow } from "../../../src/components/SearchPlaylistRow";
import { AlbumStorage } from "../../../src/components/AlbumStorage";
import { RadioStationGallery } from "../../../src/components/RadioStationGallery";
import { t } from "../../../src/i18n";
const meta = { title: "Library/Polish", render: () => <div /> } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Collections() {
  const [presentation, setPresentation] = createSignal<"grid" | "list" | "cover-flow">("grid"),
    [reverse, setReverse] = createSignal(false),
    [open, setOpen] = createSignal(false);
  return (
    <section>
      <CollectionBrowseHeader
        name="Une collection avec un nom assez long"
        count={12}
        presentation={presentation()}
        reverse={reverse()}
        onBack={() => {}}
        onReverse={() => setReverse(!reverse())}
        onPresentation={setPresentation}
      />
      <button onClick={() => setOpen(true)}>Modifier</button>
      <Show when={open()}>
        <CollectionEditorDialog busy={false} onClose={() => setOpen(false)}>
          <CollectionEditView
            name="Horizons"
            expression="genre:jazz"
            kind="smart"
            busy={false}
            error=""
            onName={() => {}}
            onExpression={() => {}}
            onSave={() => setOpen(false)}
            onAdvanced={() => {}}
            onClose={() => setOpen(false)}
          />
        </CollectionEditorDialog>
      </Show>
    </section>
  );
}
export const CollectionHeaderAndEditor: Story = {
  render: () => <Collections />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Cover Flow") }));
    expect(c.getByRole("button", { name: t("Cover Flow") })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(c.getByRole("button", { name: t("Liste compacte") }));
    expect(c.getByRole("button", { name: t("Liste compacte") })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(c.getByRole("button", { name: "Modifier" }));
    const dialog = within(document.body).getByRole("dialog");
    const box = dialog.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(innerWidth);
    expect(box.bottom).toBeLessThanOrEqual(innerHeight);
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(within(document.body).queryByRole("dialog")).toBeNull();
    canvasElement.dataset.libraryPolishChecked = "passed";
  },
};
export const SearchRows: Story = {
  render: () => (
    <section class="page global-search-page">
      <SearchPlaylistRow
        title="Horizons — sélection M3U"
        detail="Fichier de la bibliothèque · Local"
        onPlay={() => {}}
      />
      <SearchPlaylistRow
        title="Une sélection avec un nom beaucoup plus long qui doit rester lisible sur un écran étroit"
        detail="Export enregistré · Serveur"
        onPlay={() => {}}
      />
    </section>
  ),
  play: async ({ canvasElement }) => {
    for (const row of canvasElement.querySelectorAll(".global-m3u-row")) {
      const button = row.querySelector("button")!.getBoundingClientRect(),
        text = row.querySelector("span")!.getBoundingClientRect();
      expect(
        Math.abs((button.top + button.bottom) / 2 - (text.top + text.bottom) / 2),
      ).toBeLessThan(1);
      expect(text.left - button.right).toBeGreaterThanOrEqual(12);
    }
    canvasElement.dataset.libraryPolishChecked = "passed";
  },
};
export const AlbumDiscStorage: Story = {
  render: () => {
    const [disc, setDisc] = createSignal<number | undefined>();
    return (
      <section>
        <button onClick={() => setDisc(disc() === undefined ? 2 : undefined)}>Tous / CD 2</button>
        <AlbumStorage
          storage={{ total_bytes: 850000000, discs: [{ disc: 2, bytes: 420000000 }] }}
          disc={disc()}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByLabelText(t("Poids de la sélection"))).toHaveTextContent("850");
    await userEvent.click(c.getByRole("button"));
    expect(c.getByLabelText(t("Poids de la sélection"))).toHaveTextContent("420");
    canvasElement.dataset.libraryPolishChecked = "passed";
  },
};
const stations = Array.from({ length: 8 }, (_, n) => ({
  uuid: `station-${n}`,
  name: `Radio Horizons ${n + 1}`,
  country: "France",
  countryCode: "FR",
  tags: "jazz, découvertes",
  codec: "AAC",
  bitrate: 128,
  image: "",
  url: "https://example.org/audio",
  homepage: "https://example.org",
  votes: 0,
}));
export const RadioCovers: Story = {
  render: () => {
    const [favourite, setFavourite] = createSignal(new Set<string>());
    return (
      <RadioStationGallery
        stations={stations}
        loadLogo={(uuid) => stationLogoBytes(uuid.at(-1), 200)}
        writable
        favourite={(station) => favourite().has(station.uuid)}
        onFavourite={(station) =>
          setFavourite((previous) => {
            const next = new Set(previous);
            if (next.has(station.uuid)) next.delete(station.uuid);
            else next.add(station.uuid);
            return next;
          })
        }
        onPlay={() => {}}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const firstCover = canvasElement.querySelector(".radio-cover")!;
    const firstFavourite = c.getAllByRole("button", {
      name: /Ajouter .* aux favoris/,
    })[0]!;
    expect(getComputedStyle(firstFavourite).opacity).toBe("0");
    const resting = getComputedStyle(firstFavourite).backgroundColor;
    const swatch = document.createElement("span");
    swatch.style.color = "var(--accent)";
    canvasElement.append(swatch);
    const accent = getComputedStyle(swatch).color;
    swatch.remove();
    await userEvent.hover(firstCover);
    firstCover.querySelector<HTMLButtonElement>("button")!.focus();
    expect(getComputedStyle(firstFavourite).opacity).toBe("1");
    await userEvent.click(firstFavourite);
    const favourite = c.getByRole("button", {
      name: t("Retirer {0} des favoris", "Radio Horizons 1"),
    });
    expect(favourite).toHaveAttribute("aria-pressed", "true");
    expect(getComputedStyle(favourite).backgroundColor).toBe(resting);
    expect(getComputedStyle(favourite).borderTopColor).toBe(accent);
    expect(getComputedStyle(favourite.querySelector(".lucide-heart")!).fill).toBe(accent);
    await userEvent.tab();
    favourite.focus();
    const removal = favourite.querySelector(".lucide-heart-minus")!;
    expect(getComputedStyle(removal).display).toBe("block");
    expect(getComputedStyle(removal).fill).toBe("none");
    for (const card of canvasElement.querySelectorAll(".radio-cover-card")) {
      const cover = card.querySelector(".radio-cover")!.getBoundingClientRect();
      expect(Math.abs(cover.width - cover.height)).toBeLessThan(1);
      const buttons = [...card.querySelectorAll(".radio-cover > button.cover-play")].map((el) =>
        el.getBoundingClientRect(),
      );
      expect(Math.abs(buttons[0]!.height - buttons[1]!.height)).toBeLessThan(1);
      const play = card
        .querySelector("button.cover-play[data-play-reference]")!
        .getBoundingClientRect();
      const heart = card.querySelector("button.cover-favourite")!.getBoundingClientRect();
      expect(heart.top).toBeGreaterThan(play.bottom);
      expect(heart.left).toBeLessThan(play.left);
      expect(play.right).toBeLessThan(cover.right);
      expect(heart.left).toBeGreaterThan(cover.left);
      for (const button of card.querySelectorAll(".radio-cover > button.cover-play")) {
        const visibleGlyphs = [...button.querySelectorAll("svg")].filter(
          (glyph) => getComputedStyle(glyph).display !== "none",
        );
        expect(visibleGlyphs).toHaveLength(1);
        const b = button.getBoundingClientRect(),
          svg = visibleGlyphs[0]!.getBoundingClientRect();
        expect(Math.abs(b.left + b.width / 2 - svg.left - svg.width / 2)).toBeLessThan(0.6);
        expect(Math.abs(b.top + b.height / 2 - svg.top - svg.height / 2)).toBeLessThan(0.6);
      }
    }
    canvasElement.dataset.libraryPolishChecked = "passed";
  },
};

export const RadioCoversNarrow: Story = {
  ...RadioCovers,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
