import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { LibraryToolsView } from "../../../src/components/LibraryToolsView";
import { CreditEditorView } from "../../../src/components/CreditEditorView";
import type { CreditPage, DocumentPreview } from "../../../src/library/library-tools";
import "../../../src/components/LibraryTools.css";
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
          attributes: ["Guitar"],
          excluded: true,
          trusted: true,
        },
      ],
    });
    return (
      <section class="settings-card">
        <CreditEditorView
          page={page()}
          busy={false}
          {...fields()}
          onField={(k, v) => setFields((p) => ({ ...p, [k]: v }))}
          onAdd={() => {}}
          onOffset={() => {}}
          onExclude={(id, excluded) =>
            setPage((p) => ({
              ...p,
              items: p.items.map((r) => (r.id === id ? { ...r, excluded } : r)),
            }))
          }
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Exclure le crédit" }));
    expect(c.getAllByRole("button", { name: "Rétablir le crédit" })).toHaveLength(2);
    const rect = canvasElement.getBoundingClientRect();
    for (const e of canvasElement.querySelectorAll("button,input")) {
      expect(e.getBoundingClientRect().right).toBeLessThanOrEqual(rect.right + 1);
    }
  },
};
