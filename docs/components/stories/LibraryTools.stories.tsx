import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { LibraryToolsView } from "../../../src/components/LibraryToolsView";
import { CreditEditorView, CreditEditorPanel } from "../../../src/components/CreditEditorView";
import { CatalogueDisclosure } from "../../../src/components/CatalogueDisclosure";
import { RefreshButton } from "../../../src/components/RefreshButton";
import type { CreditPage, DocumentPreview } from "../../../src/library/library-tools";
import "../../../src/components/LibraryTools.css";
import "../../../src/components/CatalogueRelations.css";
const meta = {
  title: "Settings/LibraryTools",
  component: LibraryToolsView,
  args: {
    busy: false,
    spelling: "",
    filedAs: "",
    format: "catalog",
    onName: () => {},
    onFormat: () => {},
    onMerge: () => {},
    onRemove: () => {},
    onExport: () => {},
    onPreview: () => {},
    onApply: () => {},
    onCancel: () => {},
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof LibraryToolsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Administration: Story = {
  render: () => {
    const [names, setNames] = createSignal({
      spelling: "Example Orchestra",
      filedAs: "Example Ensemble",
    });
    const [format, setFormat] = createSignal("catalog");
    const [preview, setPreview] = createSignal<DocumentPreview | null>(null);
    return (
      <section class="settings-card">
        <LibraryToolsView
          busy={false}
          {...names()}
          format={format()}
          merges={{
            revision: "1111111111111111",
            items: [{ spelling: "Example", filed_as: "Example Ensemble", pending_scan: true }],
          }}
          preview={preview()}
          onName={(k, v) => setNames((n) => ({ ...n, [k]: v }))}
          onFormat={setFormat}
          onMerge={() => {}}
          onRemove={() => {}}
          onExport={() => {}}
          onPreview={(kind) =>
            setPreview({
              ticket: 1,
              kind,
              summary: {
                catalog: "replace",
                sources: "replace",
                accounts: "replace",
                managed_principal_preserved: true,
                made_at: 1700000000,
              },
            })
          }
          onApply={() => setPreview(null)}
          onCancel={() => setPreview(null)}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Examiner une sauvegarde à restaurer" }));
    expect(c.getByRole("heading", { name: "Aperçu avant application" })).toBeVisible();
    const buttons = [
      c.getByRole("button", { name: "Restaurer cette sauvegarde" }),
      c.getByRole("button", { name: "Annuler" }),
    ];
    const [a, b] = buttons.map((e) => e.getBoundingClientRect());
    expect(Math.abs(a!.height - b!.height)).toBeLessThan(1);
    if (Math.abs(a!.y - b!.y) < 2) expect(b!.left - a!.right).toBeGreaterThanOrEqual(10);
    const selector = c
      .getByRole("combobox", { name: "Format d’export du catalogue" })
      .getBoundingClientRect();
    const exporter = c.getByRole("button", { name: /^Exporter$/ }).getBoundingClientRect();
    if (canvasElement.getBoundingClientRect().width > 640)
      expect(
        Math.abs(selector.y + selector.height / 2 - (exporter.y + exporter.height / 2)),
      ).toBeLessThan(2);
    const host = canvasElement.getBoundingClientRect();
    for (const e of canvasElement.querySelectorAll("button,input")) {
      const r = e.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(host.right + 1);
    }
    await userEvent.click(buttons[1]!);
    expect(c.queryByRole("heading", { name: "Aperçu avant application" })).toBeNull();
  },
};
export const Credits: Story = {
  render: () => {
    const [fields, setFields] = createSignal({ artist: "", role: "", instrument: "", mbid: "" });
    const [page, setPage] = createSignal<CreditPage>({
      reference: "recording:fictional",
      revision: "1111111111111111",
      offset: 0,
      size: 200,
      total: 2,
      items: [
        {
          id: "2222222222222222",
          artist: "A contributor with a longer display name",
          role: "producer",
          source: "musicbrainz",
          attributes: [],
          excluded: false,
          trusted: true,
        },
        {
          id: "3333333333333333",
          artist: "Example Musician",
          role: "instrument",
          source: "manual",
          removable: true,
          attributes: ["Guitar"],
          excluded: true,
          trusted: true,
        },
      ],
    });
    return (
      <section class="page album-page">
        <CreditEditorPanel refresh={<RefreshButton busy={false} onRefresh={() => {}} />}>
          <CreditEditorView
            page={page()}
            busy={false}
            {...fields()}
            onField={(k, v) => setFields((p) => ({ ...p, [k]: v }))}
            onAdd={() => {}}
            onDelete={(row) =>
              setPage((p) => ({
                ...p,
                total: p.total - 1,
                items: p.items.filter((r) => r.id !== row.id),
              }))
            }
            onOffset={() => {}}
            onExclude={(id, excluded) =>
              setPage((p) => ({
                ...p,
                items: p.items.map((r) => (r.id === id ? { ...r, excluded } : r)),
              }))
            }
          />
        </CreditEditorPanel>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelector(".refresh-button")).not.toBeVisible();
    await userEvent.click(c.getByText("Corriger les crédits"));
    const panel = canvasElement.querySelector("details")!;
    const heading = panel.querySelector("summary")!.getBoundingClientRect();
    const refresh = c.getByRole("button", { name: "Actualiser" });
    const action = refresh.getBoundingClientRect();
    expect(
      Math.abs(action.top + action.height / 2 - heading.top - heading.height / 2),
    ).toBeLessThan(1);
    expect(heading.right - action.right).toBeLessThan(1);
    await userEvent.click(refresh);
    expect(panel.open).toBe(true);
    const mbid = c.getByRole("textbox", {
      name: "Identifiant MusicBrainz de la personne, facultatif",
    }) as HTMLInputElement;
    await userEvent.type(
      mbid,
      "https://musicbrainz.org/artist/92bb085a-2924-4479-b627-181a1835d2f5",
    );
    expect(mbid.checkValidity()).toBe(true);
    await userEvent.clear(mbid);
    await userEvent.type(mbid, "not-an-id");
    expect(mbid.checkValidity()).toBe(false);
    expect(mbid.validationMessage).toContain("MusicBrainz");
    await userEvent.clear(mbid);
    expect(mbid.checkValidity()).toBe(true);
    await userEvent.type(mbid, "   ");
    expect(mbid.checkValidity()).toBe(true);
    await userEvent.clear(mbid);
    await userEvent.click(c.getByRole("button", { name: "Exclure le crédit" }));
    expect(c.getAllByRole("button", { name: "Rétablir le crédit" })).toHaveLength(2);
    await userEvent.click(c.getByRole("button", { name: "Supprimer définitivement" }));
    expect(c.queryByText("Example Musician")).toBeNull();
    const rect = canvasElement.getBoundingClientRect();
    for (const e of canvasElement.querySelectorAll("button,input")) {
      expect(e.getBoundingClientRect().right).toBeLessThanOrEqual(rect.right + 1);
    }
    canvasElement.dataset.creditEditorChecked = "passed";
  },
};
/** The collapsed correction disclosure must occupy the same height as its neighbours. */
export const CompactCreditDisclosure: Story = {
  render: () => (
    <section class="page album-page">
      <CreditEditorPanel refresh={<RefreshButton busy={false} onRefresh={() => {}} />}>
        <p>Example editable credits</p>
      </CreditEditorPanel>
      <div class="artist-content">
        <div class="artist-metadata-section">
          <CatalogueDisclosure class="credit-neighbour" heading="Provenance de l’enrichissement">
            <p>Example source evidence</p>
          </CatalogueDisclosure>
        </div>
      </div>
    </section>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      panel = canvasElement.querySelector(".credit-editor-panel")!,
      neighbour = canvasElement.querySelector(".credit-neighbour")!;
    expect(
      Math.abs(panel.getBoundingClientRect().height - neighbour.getBoundingClientRect().height),
    ).toBeLessThan(1);
    expect(getComputedStyle(panel).backgroundColor).toBe(
      getComputedStyle(neighbour).backgroundColor,
    );
    expect(getComputedStyle(panel).backdropFilter).toBe(getComputedStyle(neighbour).backdropFilter);
    await userEvent.click(c.getByText("Corriger les crédits"));
    const summary = panel.querySelector("summary")!.getBoundingClientRect(),
      refresh = c.getByRole("button", { name: "Actualiser" }).getBoundingClientRect();
    expect(
      Math.abs(summary.top + summary.height / 2 - refresh.top - refresh.height / 2),
    ).toBeLessThan(1);
    await userEvent.click(c.getByText("Corriger les crédits"));
    expect(
      Math.abs(panel.getBoundingClientRect().height - neighbour.getBoundingClientRect().height),
    ).toBeLessThan(1);
    canvasElement.dataset.compactCreditsChecked = "passed";
  },
};
