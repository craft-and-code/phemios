import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  ArtistArtworkReport,
  type ArtworkCategory,
  type ArtworkPage,
} from "../../../src/components/ArtistArtworkReport";
import { DoctorIssuesList, DoctorSeverityToolbar } from "../../../src/components/DoctorIssuesList";
import { MissingLabelLogosView } from "../../../src/components/MissingLabelLogosView";
import { RefreshButton } from "../../../src/components/RefreshButton";
import type { DoctorIssue, Severity } from "../../../src/library/doctor";

const meta = { title: "Diagnostic/Reports", parameters: { layout: "fullscreen" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Artwork: Story = {
  render: () => {
    const [kind, setKind] = createSignal<ArtworkCategory>("all");
    const artists: ArtworkPage["items"] = [
      { name: "Artiste du Nord", reference: "artist:nord", missing: ["background", "portrait"] },
      { name: "Orchestre du Littoral", reference: "artist:littoral", missing: ["logo"] },
    ];
    const fixture = (): ArtworkPage | undefined => {
      const category = kind();
      if (category === "labels") return;
      return {
        artist_count: 3,
        missing: { logo: 1, background: 1, banner: 0, portrait: 1 },
        missing_artists: 2,
        kind: category,
        offset: 0,
        limit: 50,
        items:
          category === "all"
            ? artists
            : artists.filter((artist) => artist.missing.includes(category)),
      };
    };
    return (
      <section class="page result-page doctor-page doctor-report">
        <header class="doctor-report-heading">
          <h1 class="page-title">Visuels de la bibliothèque</h1>
        </header>
        <ArtistArtworkReport
          kind={kind()}
          page={fixture()}
          loading={false}
          unavailable={false}
          error=""
          onKind={setKind}
          onPage={() => {}}
          labels={
            <MissingLabelLogosView
              page={{
                offset: 0,
                limit: 50,
                total: 1,
                max_import_bytes: 1048576,
                import_supported: true,
                items: [
                  { name: "Littoral Disques", reference: "label:littoral", searchable: true },
                ],
              }}
              loading={false}
              writable
              error=""
              message=""
              onPage={() => {}}
              onSearch={() => {}}
              onImport={() => {}}
            />
          }
          refresh={
            <RefreshButton label="Actualiser les visuels" busy={false} onRefresh={() => {}} />
          }
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const option = canvas.getByRole("button", { name: "Bannières d’artistes" });
    const row = canvas.getByRole("link", { name: "Orchestre du Littoral" });
    expect(row).toHaveAttribute("href", "#/artist/artist%3Alittoral");
    expect(within(row.closest("li")!).getByText("Logo manquant")).toBeVisible();
    expect(row).toHaveAccessibleDescription("Logo manquant");
    expect(canvas.getByRole("button", { name: "Tous les visuels" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const artist = canvas.getByRole("link", { name: "Artiste du Nord" });
    expect(artist).toHaveAccessibleDescription("Arrière-plan manquant · Photo manquante");
    expect(canvas.getByText("Artistes concernés · 2 sur 3")).toBeVisible();
    await userEvent.click(option);
    expect(option).toHaveAttribute("aria-pressed", "true");
    expect(row).not.toBeInTheDocument();
    expect(canvas.getByText("Aucun visuel manquant dans cette catégorie.")).toBeVisible();
    const photos = canvas.getByRole("button", { name: "Photos d’artistes" });
    const labels = canvas.getByRole("button", { name: "Logos de labels" });
    expect(photos.nextElementSibling).toBe(labels);
    await userEvent.click(photos);
    expect(canvas.getByText("Arrière-plan manquant · Photo manquante")).toBeVisible();
    expect(canvas.queryByRole("link", { name: "Orchestre du Littoral" })).toBeNull();
    expect(canvas.queryByRole("link", { name: "Littoral Disques" })).toBeNull();
    await userEvent.tab();
    expect(labels).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(labels).toHaveAttribute("aria-pressed", "true");
    expect(canvas.queryByRole("link", { name: "Artiste du Nord" })).toBeNull();
    const logos = within(canvas.getByRole("region", { name: "Labels sans logo" }));
    expect(logos.getByRole("link", { name: "Littoral Disques" })).toBeVisible();
    expect(logos.getByRole("button", { name: "Rechercher un logo" })).toBeVisible();
    expect(logos.getByRole("button", { name: "Importer une image" })).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.artworkChecked = "passed";
  },
};

export const SeverityMarks: Story = {
  render: () => {
    const issues = [
      ["error", "damaged_audio"],
      ["warning", "missing_cover"],
      ["info", "other_edition"],
    ].map(([severity, type]): DoctorIssue => ({
      severity: severity as Severity,
      label: "",
      type: type!,
      detail: "Fixture diagnostics.",
      files: [],
      file_count: 0,
      files_truncated: false,
    }));
    const [severity, setSeverity] = createSignal<Severity | "">("");
    return (
      <main style={{ height: "360px" }}>
        <section class="page result-page doctor-page doctor-report">
          <header class="doctor-report-heading">
            <h1 class="page-title">État de la bibliothèque</h1>
          </header>
          <DoctorSeverityToolbar
            severity={severity()}
            onSeverity={setSeverity}
            refresh={
              <RefreshButton label="Actualiser le diagnostic" busy={false} onRefresh={() => {}} />
            }
          />
          <DoctorIssuesList issues={issues} />
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const cards = [...canvasElement.querySelectorAll(".doctor-issues > li")];
    expect(cards).toHaveLength(3);
    const shadows = cards.map((card) => getComputedStyle(card).boxShadow);
    expect(new Set(shadows).size).toBe(3);
    const canvas = within(canvasElement);
    const errors = canvas.getByRole("button", { name: "Erreurs" });
    await userEvent.click(errors);
    expect(errors).toHaveAttribute("aria-pressed", "true");
    const scroller = canvas.getByRole("main");
    const group = canvas.getByRole("group", { name: "Sévérité des diagnostics" });
    const top = group.getBoundingClientRect().top;
    scroller.scrollTop = scroller.scrollHeight;
    expect(scroller.scrollTop).toBeGreaterThan(top);
    expect(group.getBoundingClientRect().top + scroller.scrollTop).toBeCloseTo(top);
    scroller.scrollTop = 0;
    for (const shadow of shadows) expect(shadow).toContain("-2px 0px 0px 0px");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.severityChecked = "passed";
  },
};
