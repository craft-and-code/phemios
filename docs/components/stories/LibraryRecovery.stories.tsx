import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { ReattachmentView } from "../../../src/components/ReattachmentView";
import type {
  RecoveryPreview,
  RecoveryRow,
  RecoveryCandidate,
} from "../../../src/library/reattachments";
const meta = { title: "Library/DataRecovery", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const summary = { annotations: 1, plays: 3, counts: 1, relations: 0, playlists: 1, scrobbles: 0 };
const row = {
  reference: "track:@phemios/local/old/Example/01.flac",
  title: "Moved track",
  summary,
};
const target = {
  reference: "track:@phemios/local/new/Example/01.flac",
  title: "Current track",
  detail: "Example album",
};
export const PreviewAndConfirm: Story = {
  render: () => {
    const [selected, select] = createSignal<RecoveryRow>(),
      [destination, setDestination] = createSignal<RecoveryCandidate>(),
      [preview, setPreview] = createSignal<RecoveryPreview>(),
      [query, setQuery] = createSignal(""),
      [searched, search] = createSignal(false),
      [saved, save] = createSignal(false);
    return (
      <section class="page doctor-page">
        <ReattachmentView
          waiting={{
            view: "waiting",
            offset: 0,
            limit: 50,
            total: saved() ? 0 : 1,
            items: saved() ? [] : [row],
          }}
          selected={selected()}
          target={destination()}
          preview={preview()}
          query={query()}
          candidates={
            searched()
              ? { view: "candidates", offset: 0, limit: 50, total: 1, items: [target] }
              : undefined
          }
          busy={false}
          loading={false}
          writable={true}
          error=""
          message={saved() ? "Modification enregistrée dans Aède." : ""}
          onSelect={select}
          onTarget={setDestination}
          onQuery={setQuery}
          onSearch={() => search(true)}
          onPage={() => {}}
          onPreview={() =>
            setPreview({
              from: row.reference,
              to: target.reference,
              id: null,
              undo: false,
              applied: false,
              revision: "0123456789abcdef",
              summary,
            })
          }
          onApply={() => {
            save(true);
            setPreview(undefined);
            select(undefined);
          }}
          onCancel={() => {
            select(undefined);
            setPreview(undefined);
          }}
          onUndo={() => {}}
          onHistory={() => {}}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("button", { name: "Confirmer la réassociation" })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Choisir un remplaçant" }));
    await userEvent.type(c.getByRole("searchbox"), "Current");
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    await userEvent.click(c.getByRole("button", { name: "Sélectionner" }));
    await userEvent.click(c.getByRole("button", { name: "Prévisualiser la réassociation" }));
    const preview = c.getByRole("region", { name: "Aperçu de la réassociation" });
    const buttons = within(preview).getAllByRole("button");
    const first = buttons[0]!.getBoundingClientRect(),
      second = buttons[1]!.getBoundingClientRect();
    expect(second.top >= first.bottom + 7 || second.left >= first.right + 7).toBe(true);
    expect(preview.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(c.getByRole("button", { name: "Confirmer la réassociation" }));
    expect(c.getByText("Aucune donnée personnelle à réassocier.")).toBeVisible();
    canvasElement.dataset.recoveryChecked = "passed";
  },
};
