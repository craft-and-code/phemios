import { createSignal, onMount, Show } from "solid-js";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import workspaceStyles from "../../../src/styles/workspace.css?raw";
import { PhysicalCollectionView } from "../../../src/physical/PhysicalCollectionView";
import { createPhysicalCollection } from "../../../src/physical/controller";
import {
  newPhysicalItem,
  type PhysicalRecord,
  type PhysicalItem,
  type Loan,
  type Photo,
} from "../../../src/physical/model";
async function choose(scope: ReturnType<typeof within>, name: string, label: string) {
  const control = scope.getByRole("combobox", { name });
  control.scrollIntoView({ block: "center" });
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await userEvent.click(control);
  await waitFor(() =>
    expect(within(document.body).getByRole("option", { name: label })).toBeVisible(),
  );
  await userEvent.click(within(document.body).getByRole("option", { name: label }));
}
function fixture() {
  return ["vinyl", "cassette", "cd", "boxset"].map((format, index): PhysicalRecord => ({
    id: (index + 1).toString(16).padStart(64, "0"),
    owner: "fictional-owner",
    revision: 1,
    created_at: 1,
    updated_at: 1,
    item: {
      ...newPhysicalItem(),
      format: format as PhysicalItem["format"],
      title: ["Quiet Signals", "Midnight Sessions", "The Blue Room", "The Studio Years"][index]!,
      artist: ["Camille Laurent", "The Northern Lights", "Julien Moreau", "Camille Laurent"][
        index
      ]!,
      musicbrainz: index === 0 ? "12345678-1234-1234-1234-123456789abc" : null,
      digital_reference: index === 0 ? "release:fixture" : null,
      location: ["Salon · A1", "Bureau · B2", "Salon · A2", "Bibliothèque · C1"][index]!,
      condition: {
        ...newPhysicalItem().condition,
        media: index === 0 ? "VG+" : "NM",
        sleeve: index === 0 ? "VG" : "NM",
      },
      wear: {
        edges: index * 15,
        ring: index === 0 ? 50 : 0,
        creases: index * 10,
        fading: index * 8,
        scuffs: 18,
      },
      expected: index === 3 ? [{ label: "Poster", quantity: 1, present: 0 }] : [],
    },
    loans:
      index === 1
        ? [
            {
              borrower: "Morgan",
              contact: "",
              started: "2026-11-01",
              due: "2026-12-10",
              returned: null,
              notes: "",
            },
          ]
        : [],
    photos: [],
  }));
}
const photoHex =
  "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63685890000003240181a1c2b3330000000049454e44ae426082";
const meta = {
  title: "Library/PhysicalCollection",
  args: { copies: 4 },
  render: (args) => {
    let rows = Array.from({ length: args.copies }, (_, index) => {
      const original = fixture()[index % 4]!;
      return {
        ...original,
        id: (index + 1).toString(16).padStart(64, "0"),
        item: { ...original.item, title: index < 4 ? original.item.title : `Copy ${index + 1}` },
      };
    });
    const [mutation, setMutation] = createSignal(""),
      [starts, setStarts] = createSignal(0),
      [favourite, setFavourite] = createSignal(true),
      [later, setLater] = createSignal(false);
    const model = createPhysicalCollection(async (path, query = {}, method = "GET", body) => {
      if (path === "/api/me/v1/physical-identify")
        return {
          candidates:
            (body as { barcode: string }).barcode === "0602557932447"
              ? [
                  {
                    id: "74b76679-bb33-4fe7-9662-13f7e95da457",
                    title: "Master of Puppets",
                    artist: "Metallica",
                    formats: ["CD", "CD", "CD"],
                    date: "2017-11-10",
                    country: "GB",
                    label: "Blackened",
                    catalogue_number: "BLCKND005R-3",
                    source: "https://musicbrainz.org/release/74b76679-bb33-4fe7-9662-13f7e95da457",
                  },
                ]
              : [],
        };
      if (path === "/api/me/v1/physical-photo") return { hex: photoHex, extension: "png" };
      if (path !== "/api/me/v1/physical-items" && path !== "/api/me/v1/physical-cover")
        throw Error("Unsupported fixture request");
      if (method === "POST") {
        const change = body as {
          action: string;
          id: string;
          expected: number;
          item: PhysicalItem;
          loan: Loan;
          date: string;
          photo: Photo;
        };
        setMutation(
          JSON.stringify({
            ...change,
            action: path.endsWith("physical-cover") ? "cover" : change.action,
          }),
        );
        const old = rows.find((r) => r.id === change.id);
        const row: PhysicalRecord = {
          id: change.id,
          owner: "fictional-owner",
          revision: change.expected + 1,
          created_at: 1,
          updated_at: 2,
          item: structuredClone(change.action === "save" ? change.item : old!.item),
          loans: old?.loans ?? [],
          photos: old?.photos ?? [],
        };
        if (change.action === "lend") row.loans = [...row.loans, change.loan];
        if (change.action === "return")
          row.loans = row.loans.map((loan) =>
            loan.returned === null ? { ...loan, returned: change.date } : loan,
          );
        if (change.action === "photo") row.photos = [...row.photos, change.photo];
        if (path.endsWith("physical-cover"))
          row.photos = [
            {
              id: "f".repeat(64),
              kind: "cover",
              caption: "Fixture cover",
              extension: "png",
              source: "https://coverartarchive.org/release/11111111-2222-4333-8444-555555555555",
              credit: "Original rights holders",
            },
          ];
        rows = [...rows.filter((r) => r.id !== row.id), row];
        return { item: row };
      }
      if (query.id) return { item: rows.find((r) => r.id === query.id) };
      const items = rows.filter(
        (r) =>
          (!query.q || r.item.title.toLowerCase().includes(query.q.toLowerCase())) &&
          (!query.format || r.item.format === query.format) &&
          (!query.barcode || r.item.barcode === query.barcode) &&
          (!query.parent || r.item.parent === query.parent),
      );
      return {
        items: items.slice(
          Number(query.offset ?? 0),
          Number(query.offset ?? 0) + Number(query.limit ?? 50),
        ),
        total: items.length,
        offset: Number(query.offset ?? 0),
        statistics: {
          copies: rows.length,
          roots: rows.length,
          loaned: 1,
          incomplete: 1,
          valued: 0,
          values: {},
        },
      };
    });
    onMount(() => void model.load());
    return (
      <>
        <PhysicalCollectionView
          model={model}
          search={async () => []}
          onPlay={() => {}}
          actions={(row) => (
            <Show when={row.item.digital_reference}>
              <ListenLaterButtonView
                title={row.item.title}
                selected={later()}
                onToggle={async () => {
                  setLater(!later());
                }}
              />
              <CoverFavouriteButton
                title={row.item.title}
                selected={favourite()}
                onToggle={setFavourite}
              />
              <CoverPlayView
                title={row.item.title}
                reference="release:fixture"
                onPlay={async () => {
                  setStarts((v) => v + 1);
                }}
              />
              <QueueAppendView
                title={row.item.title}
                reference="release:fixture"
                class="cover-play play-action cover-queue-append"
                onAppend={async () => 3}
              />
            </Show>
          )}
          cover={(r) =>
            `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="${r.item.format === "vinyl" ? "#244238" : r.item.format === "cassette" ? "#593c42" : r.item.format === "cd" ? "#38445e" : "#6b5a3d"}"/><circle cx="350" cy="300" r="180" fill="#e8dabf" opacity=".12"/><path d="M0 400 500 80" stroke="#e9d8b1" opacity=".5" stroke-width="3"/><text x="38" y="75" font-family="sans-serif" font-size="20" fill="#dfc797">${r.item.artist}</text><text x="38" y="145" font-family="serif" font-size="32" fill="#f5ecda">${r.item.title}</text></svg>`)}`
          }
        />
        <output class="sr-only" aria-label="Lectures numériques">
          {starts()}
        </output>
        <output class="sr-only" aria-label="Dernière sauvegarde physique">
          {mutation()}
        </output>
      </>
    );
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <style>{workspaceStyles}</style>
      </>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Overview: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    expect(c.getByText("Prêté à", { exact: false })).toHaveTextContent("Morgan");
    expect(c.getByText("Contenu incomplet")).toBeVisible();
    const page = canvasElement.querySelector<HTMLElement>(".physical-page")!,
      bounds = page.getBoundingClientRect(),
      add = c.getByRole("button", { name: "Ajouter un objet" }),
      refresh = c.getByRole("button", { name: /^Actualiser$/ }),
      inset = parseFloat(getComputedStyle(page).getPropertyValue("--page-inline-padding"));
    expect(c.queryByRole("heading", { name: "Collection physique" })).toBeNull();
    expect(add.getBoundingClientRect().left - bounds.left).toBeCloseTo(inset, 0);
    expect(bounds.right - refresh.getBoundingClientRect().right).toBeCloseTo(inset, 0);
    expect(bounds.right).toBeLessThanOrEqual(innerWidth);
    const header = within(page.querySelector("header")!);
    const count = header.getByText("4 résultat(s)").getBoundingClientRect(),
      control = refresh.getBoundingClientRect();
    expect(control.left - count.right).toBeCloseTo(12, 0);
    expect(count.top + count.height / 2).toBeCloseTo(control.top + control.height / 2, 0);
    const statistics = page.querySelector<HTMLElement>(".physical-statistics")!,
      statisticsStyle = getComputedStyle(statistics);
    expect(statisticsStyle.borderTopWidth).toBe("0px");
    expect(statisticsStyle.marginTop).toBe("0px");
    expect(parseFloat(statisticsStyle.paddingBottom)).toBeLessThanOrEqual(8);
    canvasElement.dataset.physicalOverviewChecked = "passed";
  },
};

export const InventorySearch: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    const field = c.getByLabelText("Rechercher dans ma collection");
    const clearButton = () => c.getByRole("button", { name: "Effacer la recherche" });
    expect(c.queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
    await choose(c, "Format", "Vinyle");
    await userEvent.type(field, "Nonexistent title{Enter}");
    await waitFor(() => expect(c.getByText("0 résultat(s)")).toBeVisible());
    expect(c.queryByText("Quiet Signals")).toBeNull();
    const action = clearButton().getBoundingClientRect(),
      input = field.getBoundingClientRect();
    expect(action.right).toBeLessThanOrEqual(input.right);
    expect(action.left).toBeGreaterThan(input.left + input.width / 2);
    expect(action.top + action.height / 2).toBeCloseTo(input.top + input.height / 2, 0);
    await userEvent.click(clearButton());
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    await waitFor(() => expect(c.getByText("1 résultat(s)")).toBeVisible());
    expect(c.getByText("Quiet Signals")).toBeVisible();
    expect(c.queryByText("The Blue Room")).toBeNull();
    expect(c.queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
    canvasElement.dataset.physicalSearchChecked = "passed";
  },
};
export const CreateCopy: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Ajouter un objet" }));
    const form = c.getByRole("form", { name: "Modifier l’exemplaire" }),
      f = within(form);
    await userEvent.click(f.getByRole("button", { name: "Enregistrer l’exemplaire" }));
    expect(f.getByRole("textbox", { name: "Titre *" })).toHaveFocus();
    await userEvent.type(f.getByRole("textbox", { name: "Titre *" }), "Objet de vérification");
    await choose(f, "Objet", "K7");
    await userEvent.click(f.getByText("Acquisition et valeur", { exact: true }));
    await choose(within(f.getByRole("group", { name: "Prix payé" })), "Devise", "USD");
    const amount = f.getByRole("textbox", { name: "Prix payé" });
    await userEvent.type(amount, "12.50");
    expect(amount).toHaveValue("12.50");
    await userEvent.click(f.getByRole("button", { name: "Enregistrer l’exemplaire" }));
    await waitFor(() =>
      expect(c.getByLabelText("Dernière sauvegarde physique")).toHaveTextContent('"minor":1250'),
    );
    expect(c.getByLabelText("Dernière sauvegarde physique")).toHaveTextContent(
      '"format":"cassette"',
    );
    expect(c.getByLabelText("Dernière sauvegarde physique")).toHaveTextContent('"currency":"USD"');
    canvasElement.dataset.physicalCreateChecked = "passed";
  },
};

export const ScanQueue: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Scanner des objets" }));
    const input = c.getByRole("textbox", { name: "Code-barres — douchette ou saisie" });
    await userEvent.type(input, "036000291452{Enter}");
    await waitFor(() =>
      expect(c.getByRole("textbox", { name: /^Code-barres$/ })).toHaveValue("036000291452"),
    );
    await userEvent.type(input, "036000291452{Enter}");
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".physical-scan-queue li")).toHaveLength(2),
    );
    await userEvent.type(c.getByRole("textbox", { name: "Titre *" }), "Scanned copy");
    expect(c.getByRole("button", { name: "Ajouter un objet" })).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Enregistrer et scanner le suivant" }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".physical-scan-queue li")).toHaveLength(1),
    );
    expect(c.getByRole("textbox", { name: /^Code-barres$/ })).toHaveValue("036000291452");
    expect(c.getByRole("textbox", { name: "Titre *" })).toHaveValue("");
    canvasElement.dataset.physicalScanChecked = "passed";
  },
};
export const WearPreview: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Ouvrir l’exemplaire Quiet Signals" }));
    await userEvent.click(c.getByText("Usure visuelle", { exact: true }));
    const cover = canvasElement.querySelector(".physical-editor .physical-cover")!;
    const before = cover.getBoundingClientRect();
    const image = cover.querySelector("img")!.getAttribute("src");
    await userEvent.click(c.getByRole("button", { name: "Suggérer selon l’état de la pochette" }));
    const after = cover.getBoundingClientRect();
    expect(after.width).toBe(before.width);
    expect(after.height).toBe(before.height);
    expect(cover.querySelector("img")!.getAttribute("src")).toBe(image);
    expect(c.getByRole("combobox", { name: /^État du support$/ })).toHaveTextContent("VG+");
    await userEvent.click(c.getByRole("checkbox", { name: "Afficher la pochette originale" }));
    expect(getComputedStyle(cover.querySelector(".physical-wear-edges")!).opacity).toBe("0");
    canvasElement.dataset.physicalWearChecked = "passed";
  },
};

export const DigitalActions: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    const art = canvasElement.querySelector(".physical-card-art")!,
      bounds = art.querySelector(".physical-cover")!.getBoundingClientRect();
    const actions = Array.from(art.querySelectorAll("button.cover-play"));
    expect(actions).toHaveLength(4);
    for (const action of actions) {
      const r = action.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(bounds.left);
      expect(r.right).toBeLessThanOrEqual(bounds.right);
      expect(r.bottom).toBeLessThanOrEqual(bounds.bottom);
      expect(r.top).toBeGreaterThanOrEqual(bounds.top);
    }
    for (let i = 0; i < actions.length; i++)
      for (let j = i + 1; j < actions.length; j++) {
        const a = actions[i]!.getBoundingClientRect(),
          b = actions[j]!.getBoundingClientRect();
        expect(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
        ).toBe(true);
      }
    await userEvent.click(c.getByRole("button", { name: "Retirer Quiet Signals des favoris" }));
    await userEvent.click(c.getByRole("button", { name: "Lire Quiet Signals" }));
    expect(c.getByLabelText("Lectures numériques")).toHaveTextContent("1");
    expect(canvasElement.querySelector(".physical-editor")).toBeNull();
    canvasElement.dataset.physicalDigitalChecked = "passed";
  },
};

export const FormControls: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Ouvrir l’exemplaire Quiet Signals" }));
    for (const title of ["Acquisition et valeur", "Contenant et contenu", "Version numérique"])
      await userEvent.click(c.getByText(title, { exact: true }));
    const editor = canvasElement.querySelector(".physical-editor")!;
    expect(canvasElement.querySelectorAll("select")).toHaveLength(0);
    const selectors = editor.querySelectorAll('button[role="combobox"]');
    expect(selectors.length).toBeGreaterThanOrEqual(12);
    for (const row of editor.querySelectorAll(".physical-inline")) {
      const input = row.querySelector<HTMLInputElement>('input:not([type="checkbox"])'),
        button = row.querySelector<HTMLButtonElement>("button.phemios-button");
      if (input && button) {
        const a = input.getBoundingClientRect(),
          b = button.getBoundingClientRect();
        if (b.left >= a.right || a.left >= b.right)
          expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(1);
        else {
          expect(b.top - a.bottom).toBeGreaterThanOrEqual(11);
          expect(b.right).toBeLessThanOrEqual(row.getBoundingClientRect().right);
        }
      }
    }
    const inspection = c.getByLabelText("Date d’inspection"),
      defects = c.getByRole("textbox", { name: "Défauts et observations" });
    expect(
      inspection.closest(".physical-inspection")!.getBoundingClientRect().top -
        defects.closest("label")!.getBoundingClientRect().bottom,
    ).toBe(16);
    const notes = c.getByRole("textbox", { name: "Notes personnelles" }),
      tags = c.getByRole("textbox", { name: "Étiquettes (séparées par des virgules)" });
    expect(
      notes.closest("label")!.getBoundingClientRect().top -
        tags.closest("label")!.getBoundingClientRect().bottom,
    ).toBe(16);
    await userEvent.click(notes);
    for (const input of [notes, c.getByLabelText("Date d’inspection")]) {
      await userEvent.click(input);
      expect(getComputedStyle(input).outlineWidth).toBe("0px");
      expect(getComputedStyle(input).boxShadow).not.toBe("none");
    }
    const save = c.getByRole("button", { name: "Enregistrer l’exemplaire" }),
      label = save.querySelector("span")!;
    expect(getComputedStyle(label).color).toBe(getComputedStyle(save).color);
    expect(getComputedStyle(label).fontSize).toBe(getComputedStyle(save).fontSize);
    await choose(c, "Objet", "K7");
    expect(c.getByRole("combobox", { name: "Objet" })).toHaveTextContent("K7");
    expect(c.getByLabelText("Dernière sauvegarde physique")).toHaveTextContent("");
    canvasElement.dataset.physicalFormControlsChecked = "passed";
  },
};
export const CompactScanner: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Scanner des objets" }));
    const scanner = canvasElement.querySelector(".physical-scanner")!,
      last = Array.from(scanner.children)
        .filter((el) => el.getBoundingClientRect().height > 0)
        .at(-1)!;
    expect(
      scanner.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(22);
    canvasElement.dataset.physicalCompactScannerChecked = "passed";
  },
};

export const BarcodeHelp: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Scanner des objets" }));
    const input = c.getByRole("textbox", { name: "Code-barres — douchette ou saisie" }),
      identify = c.getByRole("button", { name: "Identifier sur MusicBrainz" });
    expect(document.getElementById(input.getAttribute("aria-describedby")!)!.textContent).toContain(
      "ASIN",
    );
    await userEvent.type(input, "B000000001");
    expect(identify).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, "036000291452");
    expect(identify).toBeEnabled();
    await userEvent.click(identify);
    await waitFor(() =>
      expect(c.getByText("Aucune édition MusicBrainz trouvée", { exact: false })).toHaveTextContent(
        "Aucune édition MusicBrainz trouvée",
      ),
    );
    expect(input).toHaveValue("036000291452");
    canvasElement.dataset.physicalBarcodeHelpChecked = "passed";
  },
};

/** The public MusicBrainz edition was observed for this EAN; the story makes no network request. */
export const NewBarcodeAfterScan: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Scanner des objets" }));
    const input = c.getByRole("textbox", { name: "Code-barres — douchette ou saisie" });
    await userEvent.type(input, "B000000001{Enter}");
    await waitFor(() =>
      expect(c.getByRole("textbox", { name: /^Code-barres$/ })).toHaveValue("B000000001"),
    );
    await userEvent.type(input, "0602557932447");
    const identify = c.getByRole("button", { name: "Identifier sur MusicBrainz" });
    expect(identify).toBeEnabled();
    await userEvent.click(identify);
    await waitFor(() => expect(c.getByText("Metallica — Master of Puppets")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Utiliser cette édition" }));
    expect(c.getByRole("textbox", { name: "Titre *" })).toHaveValue("Master of Puppets");
    expect(c.getByRole("textbox", { name: /^Code-barres$/ })).toHaveValue("0602557932447");
    await userEvent.click(c.getByRole("button", { name: "Enregistrer l’exemplaire" }));
    await waitFor(() =>
      expect(c.getByLabelText("Dernière sauvegarde physique")).toHaveTextContent(
        '"barcode":"0602557932447"',
      ),
    );
    expect(canvasElement.querySelectorAll(".physical-scan-queue li")).toHaveLength(1);
    canvasElement.dataset.physicalNewBarcodeChecked = "passed";
  },
};

export const SeparateViews: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    expect(canvasElement.querySelector(".physical-gallery")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Ouvrir l’exemplaire Quiet Signals" }));
    await waitFor(() => expect(canvasElement.querySelector(".physical-gallery")).toBeNull());
    const notes = c.getByRole("textbox", { name: "Notes personnelles" });
    await userEvent.type(notes, "Notes conservées entre les vues");
    await userEvent.click(c.getByRole("button", { name: /^Liste$/ }));
    expect(c.getByRole("button", { name: /^Liste$/ })).toHaveAttribute("aria-pressed", "true");
    expect(canvasElement.querySelector(".physical-gallery")).toBeVisible();
    expect(notes).not.toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Ajouter un objet" }));
    expect(notes).toBeVisible();
    expect(notes).toHaveValue("Notes conservées entre les vues");
    await userEvent.click(c.getByRole("button", { name: /^Fermer$/ }));
    expect(c.getByRole("button", { name: /^Liste$/ })).toHaveAttribute("aria-pressed", "true");
    expect(canvasElement.querySelector(".physical-gallery")).toBeVisible();
    canvasElement.dataset.physicalSeparateViewsChecked = "passed";
  },
};

export const AutomaticMetallicaScan: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Ajouter un objet" }));
    await userEvent.click(c.getByRole("button", { name: "Scanner des objets" }));
    await userEvent.type(
      c.getByRole("textbox", { name: "Code-barres — douchette ou saisie" }),
      "0602557932447",
    );
    await userEvent.click(c.getByRole("button", { name: "Ajouter le scan" }));
    await waitFor(() => expect(c.getByText("Metallica — Master of Puppets")).toBeVisible());
    expect(c.queryByRole("button", { name: "En cours" })).toBeNull();
    expect(c.getByText("Fiche ouverte")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Utiliser cette édition" }));
    expect(c.getByRole("textbox", { name: "Titre *" })).toHaveValue("Master of Puppets");
    expect(c.getByRole("textbox", { name: "Artiste" })).toHaveValue("Metallica");
    expect(c.getByRole("textbox", { name: /^Code-barres$/ })).toHaveValue("0602557932447");
    canvasElement.dataset.physicalAutoScanChecked = "passed";
  },
};

export const DiscoverableAttachments: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    expect(c.queryByRole("button", { name: "Objets" })).toBeNull();
    expect(c.queryByRole("button", { name: "Gestion" })).toBeNull();
    expect(c.queryByRole("navigation", { name: "Pagination" })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Ajouter un objet" }));
    expect(c.getByRole("button", { name: /^Liste$/ })).toBeVisible();
    const photos = c.getByText("Pochette et photos", { exact: true }),
      loans = c.getByText("Prêts et retours", { exact: true });
    expect(photos).toBeVisible();
    expect(loans).toBeVisible();
    expect(loans.closest("details")!.open).toBe(false);
    const edge = photos.closest("details")!.getBoundingClientRect();
    expect(photos.getBoundingClientRect().top - edge.top).toBeLessThanOrEqual(12);
    await userEvent.click(loans);
    expect(loans.closest("details")!.open).toBe(true);
    expect(photos.getBoundingClientRect().top).toBeLessThan(
      c.getByRole("textbox", { name: "Titre *" }).getBoundingClientRect().top,
    );
    await userEvent.click(photos);
    expect(c.getByLabelText("Photo JPEG / PNG — 6 Mio maximum")).toBeDisabled();
    expect(
      c.getByRole("button", { name: "Récupérer la pochette de cette édition" }),
    ).toBeDisabled();
    expect(c.getByRole("button", { name: "Enregistrer le prêt" })).toBeDisabled();
    expect(
      c.getByText("Enregistrez l’exemplaire pour ajouter une pochette, des photos ou un prêt."),
    ).toBeVisible();
    canvasElement.dataset.physicalAttachmentsChecked = "passed";
  },
};

export const Pagination51: Story = {
  args: { copies: 51 },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelectorAll(".physical-card")).toHaveLength(50));
    const nav = within(c.getByRole("navigation", { name: "Pagination" }));
    expect(nav.getByRole("button", { name: "Précédent" })).toBeDisabled();
    await userEvent.click(nav.getByRole("button", { name: "Suivant" }));
    await waitFor(() => expect(canvasElement.querySelectorAll(".physical-card")).toHaveLength(1));
    expect(c.getByText("Copy 51")).toBeVisible();
    expect(nav.getByRole("button", { name: "Suivant" })).toBeDisabled();
    await userEvent.click(nav.getByRole("button", { name: "Précédent" }));
    await waitFor(() => expect(canvasElement.querySelectorAll(".physical-card")).toHaveLength(50));
    canvasElement.dataset.physicalPaginationChecked = "passed";
  },
};
export const NoPagination50: Story = {
  args: { copies: 50 },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(".physical-card")).toHaveLength(50));
    expect(within(canvasElement).queryByRole("navigation", { name: "Pagination" })).toBeNull();
    canvasElement.dataset.physicalPagination50Checked = "passed";
  },
};
export const EmptyInventory: Story = {
  args: { copies: 0 },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(c.getByText("Aucun objet dans cette sélection.", { exact: false })).toBeVisible(),
    );
    expect(c.queryByRole("navigation", { name: "Pagination" })).toBeNull();
    expect(c.getByRole("button", { name: /^Liste$/ })).toHaveAttribute("aria-pressed", "true");
    canvasElement.dataset.physicalEmptyChecked = "passed";
  },
};
export const PhotosAndLoans: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(c.getByText("Quiet Signals")).toBeVisible());
    await userEvent.click(c.getByRole("button", { name: "Ouvrir l’exemplaire Quiet Signals" }));
    await userEvent.click(
      c.getByRole("button", { name: "Récupérer la pochette de cette édition" }),
    );
    await waitFor(() =>
      expect(
        canvasElement.querySelector<HTMLImageElement>(".physical-item-preview img")?.naturalWidth,
      ).toBeGreaterThan(0),
    );
    const summary = c.getByText("Pochette et photos", { exact: true });
    if (!summary.closest("details")!.open) await userEvent.click(summary);
    const file = new File(
      [Uint8Array.from(photoHex.match(/../g)!, (hex) => Number.parseInt(hex, 16))],
      "fixture.png",
      { type: "image/png" },
    );
    await userEvent.upload(c.getByLabelText("Photo JPEG / PNG — 6 Mio maximum"), file);
    await waitFor(() =>
      expect(c.getByLabelText("Dernière sauvegarde physique")).toHaveTextContent(
        '"action":"photo"',
      ),
    );
    const loans = c.getByText("Prêts et retours", { exact: true });
    expect(loans.closest("details")!.open).toBe(false);
    await userEvent.click(loans);
    await userEvent.type(c.getByRole("textbox", { name: "Prêté à *" }), "Morgan");
    await userEvent.click(c.getByRole("button", { name: "Enregistrer le prêt" }));
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Enregistrer le retour" })).toBeVisible(),
    );
    await userEvent.click(c.getByRole("button", { name: "Enregistrer le retour" }));
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Enregistrer le prêt" })).toBeVisible(),
    );
    const currentPhotos = c.getByText("Pochette et photos", { exact: true });
    if (!currentPhotos.closest("details")!.open) await userEvent.click(currentPhotos);
    const credit = c.getByRole("link", { name: "Original rights holders" });
    expect(getComputedStyle(credit).display).toBe("block");
    expect(
      getComputedStyle(canvasElement.querySelector(".physical-photo-tools > .physical-subsection")!)
        .borderTopWidth,
    ).toBe("0px");
    const currentLoans = c.getByText("Prêts et retours", { exact: true });
    await userEvent.click(currentLoans);
    expect(currentLoans.closest("details")!.open).toBe(false);
    canvasElement.dataset.physicalPhotosLoansChecked = "passed";
  },
};
