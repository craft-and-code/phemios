import { FileImportButton } from "../../../src/components/FileImportButton";
import { CreditAuditFilters } from "../../../src/components/CreditAuditFilters";
import "../../../src/components/TrackCreditsView.css";
import { CreditAuditIdentity } from "../../../src/components/CreditAuditIdentity";
import { CreditJobProgress } from "../../../src/components/CreditJobProgress";
import { ActionButton } from "../../../src/components/ActionButton";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import {
  ArtistArtworkReport,
  artworkSearchLabel,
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
          artworkAction={(row, family) => (
            <div class="doctor-artwork-actions">
              <ActionButton icon="search">{artworkSearchLabel(family)}</ActionButton>
              <FileImportButton name={row.name} onFile={() => {}} />
            </div>
          )}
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
    expect(canvas.queryByRole("button", { name: "Rechercher une photo" })).toBeNull();
    const artist = canvas.getByRole("link", { name: "Artiste du Nord" });
    const caption = within(artist.closest("li")!).getByText(
      "Arrière-plan manquant · Photo manquante",
    );
    expect(caption.getBoundingClientRect().right).toBeCloseTo(
      artist.closest("li")!.getBoundingClientRect().right,
      0,
    );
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
    expect(canvas.queryByText("Arrière-plan manquant · Photo manquante")).toBeNull();
    const photoAction = canvas.getByRole("button", { name: "Rechercher une photo" });
    expect(photoAction).toBeVisible();
    const photoRow = photoAction.closest("li")!.getBoundingClientRect();
    expect(photoAction.getBoundingClientRect().right).toBeCloseTo(photoRow.right, 0);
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
    expect(
      logos.getByRole("button", { name: "Importer une image pour Littoral Disques" }),
    ).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.artworkChecked = "passed";
  },
};

export const SeverityMarks: Story = {
  render: () => {
    const album = (name: string) => ({
      kind: "release" as const,
      reference: `release:${name}`,
      name,
    });
    const issues = (
      [
        ["error", "damaged_audio", [{ kind: "track", reference: "track:nord", name: "Le Nord" }]],
        ["warning", "missing_cover", [album("Marées")]],
        [
          "info",
          "other_edition",
          [album("Marées"), album("Une édition au titre assez long pour provoquer un retour")],
        ],
      ] satisfies [Severity, string, DoctorIssue["subjects"]][]
    ).map(([severity, type, subjects]): DoctorIssue => ({
      severity,
      label: "",
      type,
      subjects,
      facts: {},
      detail: "Fixture diagnostics.",
      files: ["/music/Example/disc.flac"],
      file_count: 1,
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
    for (const card of cards) {
      expect(getComputedStyle(card).backgroundImage).toBe("none");
      expect(getComputedStyle(card).boxShadow).not.toContain("10px");
      const file = within(card as HTMLElement).getByText("/music/Example/disc.flac");
      expect(file).toBeVisible();
      const technical = within(card as HTMLElement).getByText("Détail technique fourni par Aède");
      expect(file.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        technical.getBoundingClientRect().top,
      );
    }
    expect(new Set(shadows).size).toBe(3);
    const canvas = within(canvasElement);
    expect(canvas.getByRole("link", { name: "Le Nord" })).toHaveAttribute(
      "href",
      "#/track/track%3Anord",
    );
    expect(canvas.getAllByRole("link", { name: "Marées" })[0]).toHaveAttribute(
      "href",
      "#/album/release%3AMar%C3%A9es",
    );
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

export const WaitingCredits: Story = {
  render: () => {
    const [started, setStarted] = createSignal(0);
    return (
      <section class="page doctor-report">
        <h1>Couverture des crédits</h1>
        <ul class="doctor-issues doctor-report-stack credit-audit-results">
          <li class="doctor-report-card">
            <CreditAuditIdentity
              reference="release:example"
              title="Une édition au titre assez long pour vérifier le retour à la ligne"
              artist="Artiste du Nord"
              artistReference="artist:@phemios/local/nord"
            >
              <p>Édition · Recherche à faire</p>
              <p>Enregistrements · Recherche à faire 8</p>
            </CreditAuditIdentity>
            <CreditJobProgress onStart={() => setStarted(started() + 1)} onCancel={() => {}} />
            <output>{started()} recherche démarrée</output>
          </li>
        </ul>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("link", { name: "Artiste du Nord" })).toHaveAttribute(
      "href",
      "#/artist/artist%3A%40phemios%2Flocal%2Fnord",
    );
    expect(canvas.queryByRole("button", { name: "Gérer les crédits" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Récupérer les crédits" }));
    expect(canvas.getByText("1 recherche démarrée")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.waitingCreditsChecked = "passed";
  },
};

export const ArtworkActions: Story = {
  render: () => {
    const [kind, setKind] = createSignal<ArtworkCategory>("portrait");
    const page = (): ArtworkPage | undefined => {
      const selected = kind();
      if (selected === "labels") return;
      return {
        kind: selected,
        artist_count: 1,
        missing: { logo: 1, portrait: 1, banner: 1, background: 1 },
        missing_artists: 1,
        offset: 0,
        limit: 50,
        items: [
          {
            reference: "artist:example",
            musicbrainz_id: "11111111-2222-4333-8444-555555555555",
            name: "Un artiste au nom suffisamment long pour provoquer un retour à la ligne",
            missing: ["logo", "portrait", "banner", "background"],
          },
        ],
      };
    };
    return (
      <section class="page doctor-report">
        <h1>Visuels de la bibliothèque</h1>
        <ArtistArtworkReport
          kind={kind()}
          page={page()}
          loading={false}
          unavailable={false}
          error=""
          refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
          labels={null}
          onKind={setKind}
          onPage={() => {}}
          artworkAction={(row, family) => (
            <div class="doctor-artwork-actions">
              <ActionButton icon="search">{artworkSearchLabel(family)}</ActionButton>
              <FileImportButton name={row.name} onFile={() => {}} />
            </div>
          )}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [category, caption] of [
      ["Photos d’artistes", "Rechercher une photo"],
      ["Bannières d’artistes", "Rechercher une bannière"],
      ["Arrière-plans d’artistes", "Rechercher un arrière-plan"],
      ["Logos d’artistes", "Rechercher un logo"],
    ] as const) {
      await userEvent.click(canvas.getByRole("button", { name: category }));
      const action = canvas.getByRole("button", { name: caption });
      expect(action).toBeVisible();
      const row = action.closest("li")!,
        actions = action.parentElement!;
      expect(actions.getBoundingClientRect().right).toBeLessThanOrEqual(
        row.getBoundingClientRect().right + 1,
      );
      expect(actions.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        row.getBoundingClientRect().left,
      );
      expect(
        within(actions).getByRole("button", { name: /Importer une image pour/ }),
      ).toBeVisible();
      expect(action.closest("li")!.querySelector(":scope > small")).toBeNull();
      expect(
        within(row).getByRole("link", { name: "11111111-2222-4333-8444-555555555555" }),
      ).toHaveAttribute(
        "href",
        "https://musicbrainz.org/artist/11111111-2222-4333-8444-555555555555",
      );
    }
    await userEvent.click(canvas.getByRole("button", { name: "Tous les visuels" }));
    expect(canvasElement.querySelector(".doctor-artwork-list button")).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.artworkActionsChecked = "passed";
  },
};

export const CreditControls: Story = {
  render: () => {
    const [status, setStatus] = createSignal<
      import("../../../src/library/credit-audit").CreditStatus | ""
    >("");
    return (
      <section class="page doctor-report">
        <CreditAuditFilters
          status={status()}
          onStatus={setStatus}
          refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
        />
        <ul class="doctor-issues doctor-report-stack credit-audit-results">
          <li class="doctor-report-card">
            <CreditJobProgress onStart={() => {}} onCancel={() => {}} />
          </li>
          <li class="doctor-report-card">
            <CreditJobProgress onStart={() => {}} onCancel={() => {}} />
          </li>
        </ul>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const toolbar = canvasElement.querySelector(".credit-audit-toolbar")!,
      refresh = toolbar.querySelector(".refresh-button")!,
      filters = [...toolbar.querySelectorAll(".choices button")];
    if (window.innerWidth >= 1000)
      for (const button of filters)
        expect(
          Math.abs(button.getBoundingClientRect().top - refresh.getBoundingClientRect().top),
        ).toBeLessThan(2);
    const spaces = [...canvasElement.querySelectorAll(".credit-job")].map(
      (el) => el.parentElement!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
    );
    expect(Math.abs(spaces[0]! - spaces[1]!)).toBeLessThan(1);
    expect(spaces[0]).toBeLessThan(25);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.creditControlsChecked = "passed";
  },
};
