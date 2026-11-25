import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import workspaceStyles from "../../../src/styles/workspace.css?raw";
import { ArtistReportExportButton } from "../../../src/components/ArtistReportExportButton";
const meta = {
  title: "Catalog/ArtistReportEditions",
  render: () => {
    const [exported, setExported] = createSignal("");
    return (
      <>
        <ArtistReportExportButton
          identity="fictional-artist"
          onExport={async (edition, online) => {
            setExported(`${edition}/${online}`);
          }}
        />
        <output aria-label="Édition créée">{exported()}</output>
      </>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Choose: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    const opener = c.getByRole("button", { name: "Télécharger la fiche de l’artiste en PDF" });
    await userEvent.click(opener);
    const dialog = body.getByRole("dialog");
    expect(c.getByLabelText("Édition créée")).toBeEmptyDOMElement();
    const choice = within(dialog).getByRole("radio", { name: /Nocturne/ });
    await userEvent.click(choice);
    expect(choice).toBeChecked();
    const check = within(dialog).getByRole("checkbox", {
      name: "Rechercher des photos et des pochettes en ligne",
    });
    expect(check).toBeChecked();
    const box = dialog.getBoundingClientRect();
    expect(box.width).toBeLessThanOrEqual(window.innerWidth);
    expect(box.height).toBeLessThanOrEqual(window.innerHeight);
    const cards = dialog.querySelectorAll<HTMLElement>(".artist-report-option:not(.edition-print)");
    if (window.innerWidth >= 1200) {
      for (const card of cards) expect(card.getBoundingClientRect().width).toBeGreaterThan(260);
    }
    const actions = dialog.querySelector<HTMLElement>(".confirmation-actions")!;
    expect(actions.getBoundingClientRect().width).toBeCloseTo(dialog.clientWidth, 0);
    const create = within(dialog).getByRole("button", { name: "Créer le PDF" });
    expect(create.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    // Scroll each lazy preview into view before admitting its real bundled image.
    for (const card of cards) {
      card.scrollIntoView({ block: "nearest" });
      await waitFor(() => {
        for (const image of card.querySelectorAll("img")) {
          expect(image.complete && image.naturalWidth > 0).toBe(true);
        }
      });
    }
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le PDF" }));
    await waitFor(() =>
      expect(c.getByLabelText("Édition créée")).toHaveTextContent("nocturne/true"),
    );
    expect(body.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
    await userEvent.click(opener);
    await userEvent.click(body.getByRole("button", { name: "Annuler" }));
    expect(body.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
    canvasElement.dataset.artistReportEditionsChecked = "passed";
  },
};
export const Preview: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Télécharger la fiche de l’artiste en PDF",
      }),
    );
    canvasElement.dataset.artistReportPreview = "ready";
  },
};

/** App imports workspace CSS after component CSS; guard the real production cascade. */
export const AppStylesLoadedLast: Story = {
  decorators: [
    (Story) => (
      <>
        <Story />
        <style>{workspaceStyles}</style>
      </>
    ),
  ],
  play: Choose.play!,
};

/** The real export button stays pending through collection/rendering and remains cancellable. */
export const Pending: Story = {
  decorators: AppStylesLoadedLast.decorators!,
  render: () => {
    const [cancelled, setCancelled] = createSignal(false);
    let finish: () => void = () => {};
    return (
      <>
        <ArtistReportExportButton
          identity="pending-report"
          onExport={() =>
            new Promise<void>((resolve) => {
              finish = resolve;
            })
          }
          onCancel={() => {
            setCancelled(true);
            finish();
          }}
        />
        <output aria-label="Annulation PDF">{cancelled() ? "confirmée" : ""}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    const opener = c.getByRole("button", { name: "Télécharger la fiche de l’artiste en PDF" });
    await userEvent.click(opener);
    const dialog = body.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le PDF" }));
    const creating = within(dialog).getByRole("button", { name: "Création du PDF…" });
    expect(creating).toBeDisabled();
    expect(creating).toHaveAttribute("aria-busy", "true");
    const progress = within(dialog).getByRole("progressbar", {
      name: "Préparation des visuels et création du PDF",
    });
    expect(progress).not.toHaveAttribute("value");
    const spinner = creating.querySelector<HTMLElement>(".phemios-button-spinner")!;
    expect(spinner).not.toBeNull();
    expect(spinner.getBoundingClientRect().width).toBeGreaterThanOrEqual(12);
    expect(spinner.getBoundingClientRect().height).toBeGreaterThanOrEqual(12);
    expect(creating.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(within(dialog).getByRole("button", { name: "Arrêter" })).toBeEnabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Arrêter" }));
    expect(body.queryByRole("dialog")).toBeNull();
    expect(c.getByLabelText("Annulation PDF")).toHaveTextContent("confirmée");
    expect(opener).not.toHaveClass("download-complete");
    canvasElement.dataset.artistReportPendingChecked = "passed";
  },
};
