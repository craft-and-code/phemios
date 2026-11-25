import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { ArtistOverview } from "../../../src/components/ArtistOverview";
import { ArtistMetadataSection } from "../../../src/components/ArtistMetadataSection";
import { ArtistRelationDisclosures } from "../../../src/components/CatalogueRelations";
import { CatalogueDisclosure } from "../../../src/components/CatalogueDisclosure";
import { renderArtistReport } from "../../../src/library/artist-report-render";
import { reportFixture } from "../../../src/library/artist-report.test-fixtures";

const meta = {
  title: "Catalog/ArtistSheet",
  args: { fail: false, names: true },
  decorators: [
    (Story) => (
      <div class="artist-overview-wide">
        <Story />
      </div>
    ),
  ],
  render: (args: { fail: boolean; names: boolean }) => {
    const [result, setResult] = createSignal("");
    return (
      <div class="page artist-content">
        <ArtistOverview
          country={null}
          activity={reportFixture.artist.activity}
          onExport={async (edition) => {
            if (args.fail)
              throw Error("Téléchargement de la fiche refusé pour cet exemple de vérification.");
            const bytes = await renderArtistReport(
              reportFixture,
              new AbortController().signal,
              edition,
            );
            expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
            expect(new TextDecoder().decode(bytes.subarray(-16)).trimEnd().endsWith("%%EOF")).toBe(
              true,
            );
            setResult(`PDF généré : ${bytes.length} octets`);
          }}
          annotations={
            <section class="annotation-panel">
              <h2>Annotations de l’artiste</h2>
              <p>Une dynamique naturelle, une scène précise et des timbres chaleureux.</p>
            </section>
          }
        >
          <section class="biography">
            <h2>Biographie</h2>
            <p>{reportFixture.artist.biography.split("\n")[0]}</p>
          </section>
        </ArtistOverview>
        <h2>Discographie</h2>
        <p>À l’horizon · Échos et lumières</p>
        <ArtistMetadataSection hasNames={args.names} hasContributions hasProvenance={args.names}>
          {args.names && (
            <CatalogueDisclosure heading="Noms de l’artiste">
              <p>Laurent, Camille</p>
            </CatalogueDisclosure>
          )}
          <ArtistRelationDisclosures relations={reportFixture.relations} />
          {args.names && (
            <CatalogueDisclosure heading="Provenance de l’enrichissement">
              <p>MusicBrainz</p>
            </CatalogueDisclosure>
          )}
        </ArtistMetadataSection>
        <output aria-label="Résultat PDF">{result()}</output>
      </div>
    );
  },
} satisfies Meta<{ fail: boolean; names: boolean }>;
export default meta;
type Story = StoryObj<typeof meta>;
function checkLayout(canvasElement: HTMLElement, names = true) {
  const canvas = within(canvasElement);
  const biography = canvas.getByRole("heading", { name: "Biographie" });
  const annotations = canvas.getByRole("heading", { name: "Annotations de l’artiste" });
  const discography = canvas.getByRole("heading", { name: "Discographie" });
  expect(annotations.getBoundingClientRect().top).toBeGreaterThan(
    biography.getBoundingClientRect().bottom,
  );
  expect(discography.getBoundingClientRect().top).toBeGreaterThan(
    annotations.getBoundingClientRect().bottom,
  );
  expect(canvasElement.querySelector(".artist-introduction-main details")).toBeNull();
  const footer = canvasElement.querySelector(".artist-metadata-section")!;
  expect([...footer.querySelectorAll("summary")].map((node) => node.textContent?.trim())).toEqual([
    ...(names ? ["Noms de l’artiste"] : []),
    "Membres",
    "Groupes et collaborations",
    "Contributions aux pistes (1)",
    "Contributions aux éditions (1)",
    ...(names ? ["Provenance de l’enrichissement"] : []),
  ]);
  const panels = [...footer.querySelectorAll("details")];
  for (let index = 1; index < panels.length; index++)
    expect(
      panels[index]!.getBoundingClientRect().top -
        panels[index - 1]!.getBoundingClientRect().bottom,
    ).toBeCloseTo(8, 0);
  const card = canvasElement.querySelector<HTMLElement>(".artist-facts-card")!;
  const heading = within(card).getByRole("heading", { name: "Fiche de l’artiste" });
  const download = within(card).getByRole("button", {
    name: "Télécharger la fiche de l’artiste en PDF",
  });
  const a = heading.getBoundingClientRect(),
    b = download.getBoundingClientRect();
  expect(b.left).toBeGreaterThanOrEqual(a.right);
  expect(Math.abs(a.top + a.height / 2 - b.top - b.height / 2)).toBeLessThan(1);
  expect(b.width).toBeGreaterThanOrEqual(24);
  expect(b.height).toBeGreaterThanOrEqual(24);
  expect(download.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
  return { canvas, download, card };
}
export const LayoutAndPdf: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, download } = checkLayout(canvasElement);
    await userEvent.click(canvas.getByText("Contributions aux pistes"));
    expect(canvas.getByRole("link", { name: "Lumière du soir" })).toHaveAttribute(
      "href",
      "#/track/track%3Aguest",
    );
    await userEvent.click(download);
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog");
    expect(canvas.getByLabelText("Résultat PDF")).toBeEmptyDOMElement();
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le PDF" }));
    await waitFor(
      () => expect(canvas.getByLabelText("Résultat PDF")).toHaveTextContent("PDF généré"),
      { timeout: 15000 },
    );
    canvasElement.dataset.artistSheetChecked = "passed";
  },
};
export const RelationsOnly: Story = {
  args: { names: false },
  play: ({ canvasElement }) => {
    checkLayout(canvasElement, false);
    canvasElement.dataset.artistSheetRelationsChecked = "passed";
  },
};
export const ExportRefused: Story = {
  args: { fail: true },
  play: async ({ canvasElement }) => {
    const { canvas, download } = checkLayout(canvasElement);
    await userEvent.click(download);
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog");
    expect(canvas.getByLabelText("Résultat PDF")).toBeEmptyDOMElement();
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le PDF" }));
    const error = await within(dialog).findByText(
      "Téléchargement de la fiche refusé pour cet exemple de vérification.",
    );
    expect(error).toBeVisible();
    expect(download).toBeEnabled();
    expect(canvas.getByLabelText("Résultat PDF")).toBeEmptyDOMElement();
    canvasElement.dataset.artistSheetErrorChecked = "passed";
  },
};

export const EnglishPdf: Story = {
  globals: { language: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Download artist profile as PDF" }));
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create PDF" }));
    await waitFor(
      () => expect(canvas.getByLabelText("Résultat PDF")).toHaveTextContent("PDF généré"),
      { timeout: 15000 },
    );
    canvasElement.dataset.artistSheetEnglishChecked = "passed";
  },
};

export const PdfHover: Story = {
  play: async ({ canvasElement }) => {
    const { download } = checkLayout(canvasElement);
    const probe = document.createElement("span");
    probe.style.color = "var(--border)";
    download.append(probe);
    expect(getComputedStyle(download).borderTopColor).toBe(getComputedStyle(probe).color);
    probe.remove();
    const resting = getComputedStyle(download).backgroundColor;
    await userEvent.tab();
    download.focus();
    expect(download.matches(":focus-visible")).toBe(true);
    await waitFor(() => {
      expect(getComputedStyle(download).borderTopColor).toBe(getComputedStyle(download).color);
      expect(getComputedStyle(download).borderTopStyle).toBe("solid");
      expect(getComputedStyle(download).backgroundColor).toBe(resting);
    });
    canvasElement.dataset.pdfHoverChecked = "passed";
  },
};

export const Collaborations: Story = {
  render: () => (
    <div class="page artist-content">
      <ArtistMetadataSection hasNames={false} hasProvenance={false} hasContributions>
        <CatalogueDisclosure heading="Collaborations">
          <div class="artist-collaborations">
            {[
              "Coastline Ensemble",
              "The Northern Lights",
              "Evening Sessions",
              "A very long fictional collaboration name",
            ].map((name) => (
              <a class="collaboration-link" href="#fixture">
                {name}
              </a>
            ))}
          </div>
        </CatalogueDisclosure>
      </ArtistMetadataSection>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Collaborations", { exact: true }));
    const panel = canvasElement.querySelector("details")!;
    const summary = panel.querySelector("summary")!.getBoundingClientRect();
    const links = [...panel.querySelectorAll(".collaboration-link")].map((link) =>
      link.getBoundingClientRect(),
    );
    const first = Math.min(...links.map((link) => link.top));
    const last = Math.max(...links.map((link) => link.bottom));
    const bounds = panel.getBoundingClientRect();
    const style = getComputedStyle(panel);
    const bottom = bounds.bottom - last - parseFloat(style.borderBottomWidth);
    expect(first - summary.bottom).toBeCloseTo(parseFloat(style.paddingBottom), 0);
    expect(first - summary.bottom).toBeCloseTo(bottom, 0);
    const content = panel.querySelector(".artist-collaborations")!.getBoundingClientRect();
    expect(content.left - bounds.left - parseFloat(style.borderLeftWidth)).toBeCloseTo(
      parseFloat(style.paddingLeft),
      0,
    );
    expect(bounds.right - content.right - parseFloat(style.borderRightWidth)).toBeCloseTo(
      parseFloat(style.paddingRight),
      0,
    );
    for (const link of links) {
      expect(link.left).toBeGreaterThanOrEqual(content.left);
      expect(link.right).toBeLessThanOrEqual(content.right + 1);
    }
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
    canvasElement.dataset.collaborationsSpacingChecked = "passed";
  },
};

export const NoFacts: Story = {
  render: () => (
    <div class="page artist-content">
      <ArtistOverview
        country={null}
        activity={{ active: null, kind: null, sourceId: null, fetchedAt: 0 }}
        onExport={async () => {}}
      >
        <section class="biography">
          <h2>Biographie</h2>
          <p>Une biographie fictive sans information de fiche disponible.</p>
        </section>
      </ArtistOverview>
    </div>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("heading", { name: "Fiche de l’artiste" })).toBeNull();
    expect(
      canvas.queryByRole("button", { name: "Télécharger la fiche de l’artiste en PDF" }),
    ).toBeNull();
    const main = canvasElement.querySelector(".artist-introduction-main")!;
    expect(main.getBoundingClientRect().width).toBeCloseTo(main.parentElement!.clientWidth, 0);
    canvasElement.dataset.emptyArtistFactsChecked = "passed";
  },
};

/** Exercises the actual browser worker and its selected display-font URL, rather than the mock export. */
export const MagazineWorker: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Télécharger la fiche de l’artiste en PDF" }),
    );
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("radio", { name: /Studio/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le PDF" }));
    await waitFor(
      () => expect(canvas.getByLabelText("Résultat PDF")).toHaveTextContent("PDF généré"),
      { timeout: 15000 },
    );
    canvasElement.dataset.artistSheetMagazineChecked = "passed";
  },
};
