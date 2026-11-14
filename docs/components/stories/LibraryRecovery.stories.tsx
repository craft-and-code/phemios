import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { RefreshButton } from "../../../src/components/RefreshButton";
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
      [saved, save] = createSignal(false),
      [forget, confirmForget] = createSignal(false),
      [forgetAll, confirmForgetAll] = createSignal(false);
    return (
      <section class="page result-page doctor-page doctor-report">
        <ReattachmentView
          waiting={{
            view: "waiting",
            offset: 0,
            limit: 50,
            total: saved() ? 0 : 1,
            items: saved() ? [] : [row],
          }}
          refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
          history={{ view: "history", offset: 0, limit: 50, total: 0, items: [] }}
          canForgetAll
          forgetAllPreview={
            forgetAll() ? { total: 51, summary, revision: "0123456789abcdef" } : undefined
          }
          onForgetAll={() => confirmForgetAll(true)}
          onConfirmForgetAll={() => {
            confirmForgetAll(false);
            save(true);
          }}
          selected={selected()}
          canForget
          forgetting={forget() ? row.reference : undefined}
          forgetPreview={
            forget()
              ? { reference: row.reference, summary, revision: "0123456789abcdef" }
              : undefined
          }
          onForget={() => confirmForget(true)}
          onCancelForget={() => confirmForget(false)}
          onConfirmForget={() => {
            confirmForget(false);
            save(true);
          }}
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
            confirmForgetAll(false);
            select(undefined);
            setPreview(undefined);
          }}
          onUndo={() => {}}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("button", { name: "Confirmer la réassociation" })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Choisir un remplaçant" }));
    const search = c.getByRole("searchbox");
    const waiting = c.getByText(row.title).closest("li")!;
    expect(waiting).toContainElement(search);
    expect(search).toHaveFocus();
    await userEvent.type(search, "Current");
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    await userEvent.click(c.getByRole("button", { name: "Sélectionner" }));
    await userEvent.click(c.getByRole("button", { name: "Prévisualiser la réassociation" }));
    const preview = c.getByRole("region", { name: "Aperçu de la réassociation" });
    const previewTitle = within(preview).getByRole("heading");
    expect(
      previewTitle.getBoundingClientRect().top - preview.getBoundingClientRect().top,
    ).toBeCloseTo(17);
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

export const ForgetInline: Story = {
  render: PreviewAndConfirm.render!,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const line = c.getByText(row.title).closest("li")!;
    const actions = within(line);
    const trash = actions.getByRole("button", { name: "Supprimer les données en attente" });
    expect(trash.getBoundingClientRect().left).toBeLessThan(
      actions.getByRole("button", { name: "Choisir un remplaçant" }).getBoundingClientRect().left,
    );
    await userEvent.click(trash);
    expect(actions.getByRole("status")).toHaveTextContent("Annotations : 1");
    await userEvent.click(actions.getByRole("button", { name: "Annuler" }));
    expect(c.getByText(row.title)).toBeVisible();
    await userEvent.click(
      actions.getByRole("button", { name: "Supprimer les données en attente" }),
    );
    await userEvent.click(actions.getByRole("button", { name: /Confirmer la suppression de/ }));
    expect(c.getByText("Aucune donnée personnelle à réassocier.")).toBeVisible();
    canvasElement.dataset.recoveryChecked = "passed";
  },
};

export const ForgetAll: Story = {
  render: PreviewAndConfirm.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText("Réassociations précédentes")).toBeNull();
    const refresh = canvas.getByRole("button", { name: "Actualiser" });
    const trash = canvas.getByRole("button", { name: "Supprimer toutes les données en attente" });
    expect(trash).toHaveAttribute("aria-disabled", "false");
    expect(trash.getBoundingClientRect().right).toBeLessThan(refresh.getBoundingClientRect().left);
    expect(trash.getBoundingClientRect().top).toBeCloseTo(refresh.getBoundingClientRect().top);
    trash.focus();
    await userEvent.tab();
    expect(refresh).toHaveFocus();
    const dialog = () =>
      within(document.body).findByRole("alertdialog", {
        name: "Supprimer toutes les données en attente",
      });
    await userEvent.click(trash);
    let modal = within(await dialog());
    expect(modal.getByText(/51 références/)).toBeVisible();
    const cancel = modal.getByRole("button", { name: "Annuler" });
    expect(cancel).toHaveFocus();
    await userEvent.click(cancel);
    expect(canvas.getByText(row.title)).toBeVisible();
    await userEvent.click(trash);
    modal = within(await dialog());
    await userEvent.click(modal.getByRole("button", { name: "Tout supprimer" }));
    expect(canvas.getByText("Aucune donnée personnelle à réassocier.")).toBeVisible();
    expect(trash).toBeVisible();
    expect(trash).toHaveAttribute("aria-disabled", "true");
    expect(trash).toHaveAttribute("title", "Aucune donnée personnelle à réassocier.");
    await userEvent.click(trash);
    expect(within(document.body).queryByRole("alertdialog")).toBeNull();
    canvasElement.dataset.recoveryChecked = "passed";
  },
};

export const ForgetAllNarrow: Story = {
  ...ForgetAll,
  decorators: [
    (Story) => (
      <div style={{ width: "356px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
