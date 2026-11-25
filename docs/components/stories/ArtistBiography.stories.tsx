import { createSignal } from "solid-js";
import landscape from "../../../public/demo/landscape.svg";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, within, waitFor } from "storybook/test";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { ArtistBiography } from "../../../src/components/ArtistBiography";
const meta = {
  title: "Catalog/ArtistBiography",
  component: ArtistBiography,
  args: {
    onSave: fn(),
    onRemove: fn(),
    onDownload: fn(async () => "/Downloads/Phémios/Encyclopédie/wikipedia-fr-42.txt"),
    artist: "The Northern Lights",
    article: {
      title: "The Northern Lights",
      language: "fr",
      pageId: 42,
      revision: 91,
      retrievedAt: 1790000000000,
      text: "Une biographie fictive : de longues histoires et un voyage musical.\n\n== Les débuts ==\nLe groupe se retrouve dans un studio ! Une aventure : nouvelles chansons, nouvelles scènes.\n\n== Au fil des albums ==\nCes paragraphes servent uniquement à présenter la lecture. Les textes de Wikipédia ne sont pas inclus dans cet aperçu.\n\n== Sur scène ==\nUne dernière section, pour voir comment le texte et les images se partagent la page.",
    },
    photos: [landscape],
  },
  render: (args) => (
    <div style={{ height: "85vh", overflow: "auto" }}>
      <ArtistBiography {...args} />
    </div>
  ),
} satisfies Meta<typeof ArtistBiography>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Reading: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("heading", { name: "Les débuts" })).toBeVisible();
    expect(canvas.getByRole("link", { name: "Auteurs et historique" })).toHaveAttribute(
      "href",
      "https://fr.wikipedia.org/w/index.php?curid=42&action=history",
    );
    expect(canvas.getByText(/Les images proviennent du catalogue Aède/)).toBeVisible();
    expect(canvas.queryByText(/sans images ni tableaux/)).toBeNull();
    const toc = canvas.getByRole("navigation", { name: "Sommaire" });
    await userEvent.click(within(toc).getByRole("button", { name: "Sur scène" }));
    expect(canvas.getByRole("heading", { name: "Sur scène" })).toHaveFocus();
    expect(canvas.queryByRole("button", { name: "The Northern Lights" })).toBeNull();
    expect(canvasElement.textContent).toContain("fictive\u00a0:");
    const reader = canvasElement.querySelector(".artist-biography-reader")!;
    const prose = reader.querySelector(".wikipedia-prose")!;
    const host = reader.parentElement!;
    const gutter = parseFloat(getComputedStyle(reader).getPropertyValue("--page-inline-padding"));
    const pageWidth = 52 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const column = reader.getBoundingClientRect();
    expect(column.width).toBeCloseTo(Math.min(host.clientWidth, pageWidth) - 2 * gutter, 0);
    expect(prose.scrollWidth).toBeLessThanOrEqual(prose.clientWidth);
    canvasElement.dataset.biographyReadingChecked = "passed";
  },
};

export const Overview: Story = {};

export const LongReading: Story = {
  render: (args) => (
    <div style={{ height: "85vh", overflow: "auto" }}>
      <StickyHeader>
        <div class="page-heading">
          <span>Navigation</span>
        </div>
      </StickyHeader>
      <ArtistBiography {...args} />
    </div>
  ),
  args: {
    photos: [],
    article: {
      ...meta.args.article,
      text: Array.from(
        { length: 8 },
        (_, index) =>
          `== Section ${index + 1} ==\n${"A fictional musical history unfolds over several records. ".repeat(90)}`,
      ).join("\n\n"),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      scroller = canvasElement.querySelector(".artist-biography-reader")!.parentElement!;
    await userEvent.click(
      within(canvas.getByRole("navigation", { name: "Sommaire" })).getByRole("button", {
        name: "Section 8",
      }),
    );
    await waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(120));
    await userEvent.click(canvas.getByRole("button", { name: "Retour en haut" }));
    await waitFor(() => expect(scroller.scrollTop).toBeLessThan(1), { timeout: 3000 });
    expect(canvas.getByRole("heading", { name: "The Northern Lights" })).toHaveFocus();
    expect(canvas.queryByRole("button", { name: "Retour en haut" })).toBeNull();
  },
};

export const Download: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Télécharger la biographie complète" }),
    );
    await waitFor(() => expect(args.onDownload).toHaveBeenCalledTimes(1));
    expect(args.onDownload).toHaveBeenCalledWith(args.article);
    expect(canvas.getByRole("button", { name: "Télécharger la biographie complète" })).toHaveClass(
      "download-complete",
    );
    expect(canvas.getByRole("heading", { name: args.article.title })).toBeVisible();
  },
};

export const SaveForOffline: Story = {
  render: (args) => {
    const [saved, setSaved] = createSignal(false);
    return (
      <ArtistBiography
        {...args}
        saved={saved()}
        onSave={(article) => {
          args.onSave?.(article);
          setSaved(true);
        }}
        onRemove={(article) => {
          args.onRemove?.(article);
          setSaved(false);
        }}
      />
    );
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Enregistrer pour lire hors connexion" });
    const download = canvas.getByRole("button", { name: "Télécharger la biographie complète" });
    expect(save.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(save);
    expect(args.onSave).toHaveBeenCalledWith(args.article);
    const remove = canvas.getByRole("button", { name: "Retirer la copie locale" });
    expect(remove).toBeEnabled();
    expect(remove).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard(" ");
    expect(args.onRemove).toHaveBeenCalledWith(args.article);
    expect(save).toHaveAttribute("aria-pressed", "false");
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(save).toHaveAttribute("aria-pressed", "true");
    canvasElement.dataset.biographySavedChecked = "passed";
  },
};
export const SaveUnavailable: Story = {
  args: {
    saveDisabled: true,
    saveUnavailable: "Connectez-vous pour accéder aux données de votre compte.",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      canvas.getByRole("button", { name: "Enregistrer pour lire hors connexion" }),
    ).toBeDisabled();
    expect(
      canvas.getByRole("button", { name: "Télécharger la biographie complète" }),
    ).toBeEnabled();
  },
};

export const ExternalResources: Story = {
  args: {
    photos: [],
    article: {
      ...meta.args.article,
      text: "Biographie fictive.\n\n=== Liens externes ===\nRessources relatives à la musique : Example Music · Example Archive",
      externalLinks: [
        { label: "Example Music", url: "https://music.example/artist" },
        { label: "Example Archive", url: "https://archive.example/artist" },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("link", { name: "Example Music" })).toHaveAttribute(
      "href",
      "https://music.example/artist",
    );
    expect(canvas.getByRole("link", { name: "Example Archive" })).toHaveAttribute(
      "rel",
      "noreferrer noopener",
    );
    expect(canvasElement.querySelector("script")).toBeNull();
  },
};

export const SaveHover: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Enregistrer pour lire hors connexion" });
    const before = save.getBoundingClientRect();
    const background = getComputedStyle(save).backgroundColor;
    const resting = getComputedStyle(save).color;
    await userEvent.tab();
    expect(save).toHaveFocus();
    expect(save.matches(":focus-visible")).toBe(true);
    await waitFor(() => {
      expect(getComputedStyle(save).color).not.toBe(resting);
      expect(getComputedStyle(save).borderTopColor).toBe(getComputedStyle(save).color);
      expect(getComputedStyle(save).backgroundColor).toBe(background);
    });
    expect(save.getBoundingClientRect().width).toBe(before.width);
    expect(save.getBoundingClientRect().height).toBe(before.height);
    expect(before.width).toBeGreaterThanOrEqual(24);
    expect(before.height).toBeGreaterThanOrEqual(24);
    canvasElement.dataset.biographyHoverChecked = "passed";
  },
};

export const Saving: Story = {
  args: { saved: true, saving: true },
  play: async ({ canvasElement, args }) => {
    const save = within(canvasElement).getByRole("button", { name: "Retirer la copie locale" });
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute("aria-busy", "true");
    await userEvent.click(save);
    expect(args.onRemove).not.toHaveBeenCalled();
    canvasElement.dataset.biographySavingChecked = "passed";
  },
};
