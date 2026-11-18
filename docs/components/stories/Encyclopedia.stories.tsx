import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { BiographyTextView } from "../../../src/components/BiographyTextView";
import { WikipediaReader } from "../../../src/encyclopedia/WikipediaReader";
import { biographyLinker } from "../../../src/library/biography-links";
import { encyclopediaRows } from "../../../src/encyclopedia/catalog";
import { ReferenceGrid } from "../../../src/encyclopedia/ReferenceGrid";
import { locale } from "../../../src/i18n";

const meta = {
  title: "Tools/Encyclopedia",
  parameters: { layout: "padded" },
  args: { maxWidth: "100%" },
  render: (args) => (
    <div style={{ "max-width": args.maxWidth }}>
      <ReferenceGrid rows={encyclopediaRows("", "", locale())} />
    </div>
  ),
} satisfies Meta<{ maxWidth: string }>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReferenceCards: Story = {
  play: ({ canvasElement }) => {
    const [first, ...others] = within(canvasElement)
      .getAllByRole("article")
      .map((card) => card.getBoundingClientRect());
    if (!first) throw new Error("No reference cards rendered.");
    const nextColumn = others.find((card) => card.top === first.top);
    const nextRow = others.find((card) => card.left === first.left);
    if (!nextRow) throw new Error("No second row of reference cards rendered.");
    const horizontalGap = nextColumn ? nextColumn.left - first.right : 18;
    expect(horizontalGap).toBeCloseTo(18, 1);
    expect(nextRow.top - first.bottom).toBeCloseTo(horizontalGap, 1);
    canvasElement.dataset.referenceGapsChecked = "passed";
  },
};

export const NarrowReferenceCards: Story = {
  ...ReferenceCards,
  args: { maxWidth: "320px" },
};

export const CompactReferenceCards: Story = {
  args: { maxWidth: "152px" },
  play: ({ canvasElement }) => {
    const cards = within(canvasElement).getAllByRole("article");
    for (const card of cards) {
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    }
    const [first, second] = cards;
    expect(second!.getBoundingClientRect().top - first!.getBoundingClientRect().bottom).toBeCloseTo(
      18,
      1,
    );
    canvasElement.dataset.referenceGapsChecked = "passed";
  },
};

export const SavedArticle: Story = {
  render: (args) => {
    const link = biographyLinker([{ name: "Aurore magnétique", reference: "artist:aurora" }], "");
    const props = {
      article: {
        language: "fr" as const,
        pageId: 42,
        revision: 91,
        retrievedAt: 1790000000000,
        title: "Les studios indépendants",
        text: "Histoire fictive : Aurore magnétique enregistre ses premières chansons dans un ancien atelier. Le groupe y travaille le soir, après les répétitions, et accueille parfois des artistes venus d’autres villes. Au fil des sessions, le studio devient un lieu de rencontre pour les musiciens de la région.\n\n== Liens externes ==\nArchives du studio",
        externalLinks: [{ label: "Archives du studio", url: "https://archives.example/studio" }],
      },
      retained: true,
      busy: false,
      loading: false,
      downloading: false,
      native: false,
      writable: true,
      saving: false,
      onBack: () => {},
      onSave: () => {},
      onDownload: async () => false,
      onRefresh: () => {},
      onRemove: () => {},
      renderText: (text: string) => (
        <BiographyTextView parts={link(text)} onYear={() => {}} onGenre={() => {}} />
      ),
    };
    return (
      <section class="page result-page encyclopedia-page" style={{ "max-width": args.maxWidth }}>
        <div class="wikipedia-panel">
          <WikipediaReader {...props} />
        </div>
      </section>
    );
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = canvasElement.querySelector(".wikipedia-panel")!;
    const reader = panel.querySelector(".wikipedia-reader")!;
    const prose = reader.querySelector(".wikipedia-prose")!;
    const gutter = parseFloat(getComputedStyle(reader).getPropertyValue("--page-inline-padding"));
    const pageWidth = 52 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const host = panel.getBoundingClientRect(),
      column = reader.getBoundingClientRect();
    expect(column.width).toBeCloseTo(Math.min(host.width, pageWidth - 2 * gutter), 0);
    expect(column.left - host.left).toBeCloseTo(host.right - column.right, 0);
    expect(prose.scrollWidth).toBeLessThanOrEqual(prose.clientWidth);
    expect(canvas.getByRole("link", { name: "Aurore magnétique" })).toHaveAttribute(
      "href",
      "#/artist/artist%3Aaurora",
    );
    expect(canvas.getByRole("link", { name: "Archives du studio" })).toHaveAttribute(
      "href",
      "https://archives.example/studio",
    );
    expect(prose.textContent).toContain("fictive\u00a0:");
    canvasElement.dataset.savedReaderChecked = "passed";
  },
};

export const NarrowSavedArticle: Story = {
  ...SavedArticle,
  args: { maxWidth: "320px" },
};
