import { TidalAlbums } from "../../../src/components/TidalAlbums";
import { createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { StreamingPage } from "../../../src/views/StreamingPage";
import { t } from "../../../src/i18n";
const meta = { title: "Media/Streaming", component: StreamingPage } satisfies Meta<
  typeof StreamingPage
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Services: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(document.body);
    const header = c.getByText(t("Retrouvez ici les services de musique en ligne."));
    expect(header.closest(".page-heading")).toBeVisible();
    expect(c.queryByRole("heading", { name: t("Streaming"), level: 1 })).toBeNull();
    expect(c.getByRole("button", { name: t("Déconnecter TIDAL") })).toBeDisabled();
    const logoAreas: number[] = [];
    for (const name of ["Qobuz", "TIDAL"]) {
      const image = c.getByRole("img", { name }) as HTMLImageElement;
      await waitFor(() => expect(image.complete && image.naturalWidth > 0).toBe(true));
      expect(new URL(image.src).origin).toBe(location.origin);
      expect(c.getByRole("heading", { name })).toBeVisible();
      const box = image.getBoundingClientRect(),
        card = image.closest(".settings-card")!.getBoundingClientRect();
      expect(box.width / box.height).toBeCloseTo(image.naturalWidth / image.naturalHeight, 1);
      logoAreas.push(box.width * box.height);
      const heading = c.getByRole("heading", { name }).getBoundingClientRect();
      expect(Math.abs(box.top + box.height / 2 - heading.top - heading.height / 2)).toBeLessThan(1);
      expect(box.width).toBeLessThanOrEqual(180);
      expect(box.left).toBeGreaterThanOrEqual(card.left);
      expect(box.right).toBeLessThanOrEqual(card.right);

      const trigger = c.getByRole("button", { name: t("Connexion à {0}", name) });
      await userEvent.click(trigger);
      const dialog = body.getByRole("dialog") as HTMLDialogElement;
      expect(dialog).toHaveAccessibleName(t("Connexion à {0}", name));
      expect(dialog).toHaveAccessibleDescription(new RegExp(name));
      expect(dialog.querySelector("input")).toBeNull();
      const close = within(dialog).getByRole("button", { name: t("Fermer") });
      expect(close).toHaveFocus();
      const bounds = close.getBoundingClientRect(),
        frame = dialog.getBoundingClientRect();
      expect(bounds.right).toBeLessThan(frame.right);
      expect(bounds.bottom).toBeLessThan(frame.bottom);
      if (name === "Qobuz") await userEvent.click(close);
      else dialog.close();
      await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
      expect(trigger).toHaveFocus();
    }
    expect(Math.max(...logoAreas) / Math.min(...logoAreas)).toBeLessThan(1.5);
    canvasElement.dataset.streamingChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Services,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

/** The actual dialog with fictional results; the explorable scenario performs no browser handoff. */
export const TidalAuthorization: Story = {
  render: () => {
    const [cancelled, setCancelled] = createSignal(0);
    return (
      <div data-tidal-cancellations={cancelled()}>
        <StreamingPage
          testTidal={(clientId) => {
            let stop: () => void = () => {};
            const finished = new Promise<void>((resolve, reject) => {
              if (clientId === "fixture-pending") {
                stop = () => reject(new Error("Cancelled fixture"));
              } else if (clientId === "fixture-denied") {
                reject(new Error(t("Autorisation TIDAL refusée ou annulée.")));
              } else {
                resolve();
              }
            });
            return {
              finished,
              cancel: () => {
                setCancelled((count) => count + 1);
                stop();
              },
            };
          }}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const body = within(document.body);
    const trigger = c.getByRole("button", { name: t("Connexion à {0}", "TIDAL") });
    await userEvent.click(trigger);
    const dialog = body.getByRole("dialog");
    const modal = within(dialog);
    const field = modal.getByRole<HTMLInputElement>("textbox", { name: t("Client ID") });
    const submit = modal.getByRole("button", { name: t("Tester la connexion") });
    expect(field).toHaveFocus();
    expect(dialog.querySelectorAll("input")).toHaveLength(1);
    for (const control of [field, submit]) {
      const bounds = control.getBoundingClientRect();
      const frame = dialog.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThan(frame.left);
      expect(bounds.right).toBeLessThan(frame.right);
    }
    const close = modal.getByRole("button", { name: t("Fermer") });
    expect(submit.getBoundingClientRect().left).toBeGreaterThan(
      close.getBoundingClientRect().right,
    );
    await userEvent.click(submit);
    expect(field.validity.valueMissing).toBe(true);
    expect(modal.queryByRole("status")).toBeNull();
    await userEvent.type(field, "fixture-denied");
    await userEvent.keyboard("{Enter}");
    expect(await modal.findByRole("alert")).toHaveTextContent(
      t("Autorisation TIDAL refusée ou annulée."),
    );
    await userEvent.clear(field);
    expect(modal.queryByRole("alert")).toBeNull();
    await userEvent.type(field, "fixture-verified");
    await userEvent.click(submit);
    expect(await modal.findByRole("status")).toHaveTextContent(t("Connexion TIDAL vérifiée."));
    expect(c.getByText(t("Connexion vérifiée"))).toBeVisible();
    await userEvent.clear(field);
    await userEvent.type(field, "fixture-pending");
    await userEvent.click(submit);
    expect(submit).toBeDisabled();
    expect(field).toHaveAttribute("readonly");
    expect(modal.getByRole("status")).toHaveTextContent(
      t("Terminez l’autorisation TIDAL dans votre navigateur."),
    );
    await userEvent.click(modal.getByRole("button", { name: t("Annuler") }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    expect(canvasElement.querySelector("[data-tidal-cancellations]")).toHaveAttribute(
      "data-tidal-cancellations",
      "1",
    );
    expect(trigger).toHaveFocus();
    canvasElement.dataset.tidalChecked = "passed";
  },
};

export const TidalSavedAlbums: Story = {
  render: () => {
    let connected = true;
    let laterAttempts = 0;
    return (
      <StreamingPage
        tidalLibrary={{
          connect: () => {
            connected = true;
            return { finished: Promise.resolve(), cancel: () => {} };
          },
          status: async () => connected,
          albums: async (cursor) => {
            if (!connected) return null;
            if (cursor && laterAttempts++ === 0) throw new Error("Erreur réseau fictive");
            return {
              albums: cursor
                ? [
                    {
                      id: "first",
                      title: "Les heures basses",
                      artists: [],
                      cover: null,
                      url: null,
                    },
                    {
                      id: "second",
                      title: "Les lignes bleues",
                      artists: [],
                      cover: null,
                      url: null,
                    },
                  ]
                : [
                    {
                      id: "first",
                      title: "Les heures basses",
                      artists: ["Aline Martin"],
                      cover: null,
                      url: "https://tidal.com/browse/album/123",
                    },
                    {
                      id: "long",
                      title: "De l’autre côté des grandes collines du nord",
                      artists: ["Camille Verne"],
                      cover: null,
                      url: null,
                    },
                  ],
              next: cursor ? null : "next",
            };
          },
          disconnect: async () => {
            connected = false;
          },
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const title = t("Albums enregistrés sur TIDAL");
    const section = await c.findByRole("region", { name: title });
    const albums = within(section);
    const first = await albums.findByRole("link", { name: "Les heures basses" });
    expect(first).toHaveAttribute("href", "https://tidal.com/browse/album/123");
    const boxes = Array.from(section.querySelectorAll(".tidal-album-artwork"));
    expect(boxes).toHaveLength(2);
    const frame = section.getBoundingClientRect();
    for (const artwork of boxes) {
      const cover = artwork.getBoundingClientRect();
      const icon = artwork.querySelector("svg")!.getBoundingClientRect();
      expect(cover.right).toBeLessThanOrEqual(frame.right);
      expect(cover.left).toBeGreaterThanOrEqual(frame.left);
      expect(cover.height).toBeCloseTo(cover.width, 0);
      expect(Math.abs((cover.left + cover.right - icon.left - icon.right) / 2)).toBeLessThan(1);
      expect(Math.abs((cover.top + cover.bottom - icon.top - icon.bottom) / 2)).toBeLessThan(1);
    }
    await userEvent.click(albums.getByRole("button", { name: t("Afficher plus d’albums") }));
    expect(await albums.findByRole("alert")).toHaveTextContent("Erreur réseau fictive");
    expect(first).toBeVisible();
    await userEvent.click(albums.getByRole("button", { name: t("Réessayer") }));
    expect(await albums.findByText("Les lignes bleues")).toBeVisible();
    expect(albums.getAllByText("Les heures basses")).toHaveLength(1);

    const disconnect = c.getByRole("button", { name: t("Déconnecter TIDAL") });
    expect(disconnect.closest(".settings-card")).toBe(
      c.getByRole("button", { name: t("Reconnecter TIDAL") }).closest(".settings-card"),
    );
    await userEvent.click(disconnect);
    await waitFor(() => expect(c.queryByRole("region", { name: title })).toBeNull());
    expect(disconnect).toBeDisabled();
    const trigger = c.getByRole("button", { name: t("Connexion à {0}", "TIDAL") });
    await userEvent.click(trigger);
    const modal = within(within(document.body).getByRole("dialog"));
    await userEvent.type(modal.getByRole("textbox", { name: t("Client ID") }), "fixture-albums");
    await userEvent.click(modal.getByRole("button", { name: t("Se connecter") }));
    expect(await modal.findByText(t("Compte TIDAL connecté."))).toBeVisible();
    await userEvent.click(modal.getByRole("button", { name: t("Fermer") }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(await c.findByRole("link", { name: "Les heures basses" })).toBeVisible();
    canvasElement.dataset.tidalAlbumsChecked = "passed";
  },
};

const catalogueEntry = (title: string) => ({
  id: title,
  title,
  artists: ["Aline Martin"],
  cover: null,
  url: "https://tidal.com/browse/album/123",
});

export const TidalCatalogue: Story = {
  render: () => {
    const albums = async (cursor?: string) => ({
      albums: [catalogueEntry(cursor ? "Deuxième album" : "Album enregistré")],
      next: cursor ? null : "more",
    });
    return (
      <>
        <StreamingPage
          tidalCatalogue
          tidalLibrary={{
            connect: () => ({ finished: Promise.resolve(), cancel: () => {} }),
            disconnect: async () => {},
            albums,
            catalogue: async (request, cursor) =>
              request.kind === "albums"
                ? albums(cursor)
                : {
                    albums: [
                      catalogueEntry(
                        request.kind === "discovery" ? "Piste recommandée" : "Liste enregistrée",
                      ),
                    ],
                    next: null,
                  },
          }}
        />
        <section class="page result-page global-search-page">
          <TidalAlbums
            request={{ kind: "search", query: "Lignes" }}
            service={{
              connect: () => ({ finished: Promise.resolve(), cancel: () => {} }),
              disconnect: async () => {},
              albums,
              catalogue: async () => ({
                albums: [catalogueEntry("Les lignes du catalogue")],
                next: null,
              }),
            }}
          />
        </section>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const provider = await canvas.findByRole("button", { name: "TIDAL" });
    expect(provider).toHaveAttribute("aria-pressed", "true");
    expect(provider.closest(".settings-card")).toHaveClass("streaming-service-selected");
    const reconnect = canvas.getByRole("button", { name: t("Reconnecter TIDAL") });
    const disconnect = canvas.getByRole("button", { name: t("Déconnecter TIDAL") });
    const card = reconnect.closest(".settings-card")!.getBoundingClientRect();
    const connectBounds = reconnect.getBoundingClientRect();
    const disconnectBounds = disconnect.getBoundingClientRect();
    expect(disconnectBounds.right).toBeLessThan(card.right);
    expect(disconnectBounds.left).toBeGreaterThan(card.left);
    const sameRow = Math.abs(connectBounds.top - disconnectBounds.top) < 1;
    if (window.innerWidth >= 1000) expect(sameRow).toBe(true);
    if (sameRow) {
      expect(disconnectBounds.left).toBeGreaterThan(connectBounds.right);
    } else {
      expect(disconnectBounds.top).toBeGreaterThan(connectBounds.bottom);
    }
    await userEvent.click(canvas.getByRole("button", { name: t("Afficher plus d’albums") }));
    expect(await canvas.findByRole("link", { name: "Deuxième album" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: t("Recommandations") }));
    expect(await canvas.findByRole("link", { name: "Piste recommandée" })).toBeVisible();
    expect(canvas.queryByRole("link", { name: "Album enregistré" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: t("Listes") }));
    expect(await canvas.findByRole("link", { name: "Liste enregistrée" })).toBeVisible();
    expect(disconnect).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: t("Albums") }));
    expect(await canvas.findByRole("link", { name: "Album enregistré" })).toBeVisible();
    expect(canvas.getByRole("link", { name: "Deuxième album" })).toBeVisible();
    const search = canvas.getByRole("region", { name: t("Albums du catalogue TIDAL") });
    expect(within(search).getByRole("link", { name: "Les lignes du catalogue" })).toBeVisible();
    expect(search.querySelector(".tidal-search-logo")).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tidalCatalogueChecked = "passed";
  },
};
