import { TidalAlbums } from "../../../src/components/TidalAlbums";
import { createSignal } from "solid-js";
import { expect, fn, mocked, userEvent, within, waitFor } from "storybook/test";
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
    expect(c.getByRole("button", { name: t("Déconnexion") })).toBeDisabled();
    const separator = header.closest(".page-sticky-header")!.getBoundingClientRect().bottom;
    const firstCard = canvasElement
      .querySelector(".streaming-services .settings-card")!
      .getBoundingClientRect().top;
    expect(firstCard - separator).toBeLessThanOrEqual(22);
    const logoAreas: number[] = [];
    for (const name of ["Qobuz", "TIDAL"]) {
      const image = c.getByRole("img", { name }) as HTMLImageElement;
      await waitFor(() => expect(image.complete && image.naturalWidth > 0).toBe(true));
      expect(new URL(image.src).origin).toBe(location.origin);
      expect(c.getByRole("heading", { name })).toBeVisible();
      if (name === "Qobuz")
        expect(
          within(image.closest("section")!).getByText("Coming Soon", { exact: true }),
        ).toBeVisible();
      const box = image.getBoundingClientRect(),
        card = image.closest(".settings-card")!.getBoundingClientRect();
      expect(box.width / box.height).toBeCloseTo(image.naturalWidth / image.naturalHeight, 1);
      logoAreas.push(box.width * box.height);
      const heading = c.getByRole("heading", { name }).getBoundingClientRect();
      expect(Math.abs(box.top + box.height / 2 - heading.top - heading.height / 2)).toBeLessThan(1);
      expect(box.width).toBeLessThanOrEqual(180);
      expect(box.left).toBeGreaterThanOrEqual(card.left);
      expect(box.right).toBeLessThanOrEqual(card.right);

      const trigger = c.getByRole("button", {
        name: name === "TIDAL" ? t("Connexion") : t("Connexion à {0}", name),
      });
      await userEvent.click(trigger);
      const dialog = body.getByRole("dialog") as HTMLDialogElement;
      expect(dialog).toHaveAccessibleName(t("Connexion à {0}", name));
      expect(dialog).toHaveAccessibleDescription(name === "Qobuz" ? "Coming Soon" : /TIDAL/);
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
    const trigger = c.getByRole("button", { name: t("Connexion") });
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
    let disconnectAttempts = 0;
    return (
      <StreamingPage
        tidalLibrary={{
          connect: () => {
            connected = true;
            return { finished: Promise.resolve(), cancel: () => {} };
          },
          status: async () => ({ connected }),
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
            if (disconnectAttempts++ === 0) {
              await new Promise((resolve) => setTimeout(resolve, 100));
              throw new Error("Déconnexion refusée pour le test");
            }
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

    const disconnect = c.getByRole("button", { name: t("Déconnexion") });
    const trigger = c.getByRole("button", { name: t("Connexion") });
    expect(trigger).toBeDisabled();
    expect(disconnect.closest(".settings-card")).toBe(
      c.getByRole("button", { name: t("Connexion") }).closest(".settings-card"),
    );
    disconnect.focus();
    await userEvent.keyboard("{Enter}");
    expect(await c.findByRole("alert")).toHaveTextContent("Déconnexion refusée pour le test");
    expect(trigger).toBeDisabled();
    expect(disconnect).toBeEnabled();
    expect(disconnect).toHaveFocus();
    await userEvent.click(disconnect);
    await waitFor(() => expect(c.queryByRole("region", { name: title })).toBeNull());
    expect(disconnect).toBeDisabled();
    expect(trigger).toBeEnabled();
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    const modal = within(within(document.body).getByRole("dialog"));
    await userEvent.type(modal.getByRole("textbox", { name: t("Client ID") }), "fixture-albums");
    await userEvent.click(modal.getByRole("button", { name: t("Se connecter") }));
    expect(await modal.findByText(t("Compte TIDAL connecté."))).toBeVisible();
    await userEvent.click(modal.getByRole("button", { name: t("Fermer") }));
    await waitFor(() => expect(disconnect).toHaveFocus());
    expect(trigger).toBeDisabled();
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
    const reconnect = canvas.getByRole("button", { name: t("Connexion") });
    const disconnect = canvas.getByRole("button", { name: t("Déconnexion") });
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

export const TidalExpiredSession: Story = {
  render: () => {
    let rejected = false;
    return (
      <StreamingPage
        tidalLibrary={{
          status: async () => ({
            connected: !rejected,
            clientId: "demo-phemios",
            reconnect: rejected,
          }),
          albums: async () => {
            rejected = true;
            throw new Error(t("La session TIDAL a expiré. Reconnectez votre compte."));
          },
          // The catalogue cache can still have data from the previously accepted grant.
          cached: () => ({ albums: [catalogueEntry("Ancien résultat")], next: null }),
          connect: () => ({ finished: Promise.resolve(), cancel: () => {} }),
          disconnect: async () => {
            throw new Error("Disabled action must not run");
          },
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => {
      expect(canvas.getByRole("alert")).toHaveTextContent(
        t("La session TIDAL a expiré. Reconnectez votre compte."),
      );
    });
    expect(canvas.getByRole("button", { name: t("Déconnexion") })).toBeDisabled();
    expect(canvas.queryByRole("link", { name: "Ancien résultat" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: t("Connexion") }));
    const dialog = within(within(document.body).getByRole("dialog"));
    expect(dialog.getByRole("textbox", { name: t("Client ID") })).toHaveValue("demo-phemios");
    canvasElement.dataset.tidalExpiredChecked = "passed";
  },
};

/** The player URL is intercepted by the browser regression; the story uses a public album ID. */
export const TidalAlbumEmbed: Story = {
  render: () => {
    const [album, setAlbum] = createSignal<string>();
    const [audioActive, setAudioActive] = createSignal(false);
    const [suspended, setSuspended] = createSignal(true);
    return (
      <>
        <button type="button" onClick={() => setAudioActive(true)}>
          Préparer la lecture locale de test
        </button>
        <button type="button" onClick={() => setSuspended(true)}>
          Confirmer la libération audio de test
        </button>
        <StreamingPage
          tidalLibrary={{
            status: async () => ({ connected: true }),
            connect: () => ({ finished: Promise.resolve(), cancel: () => {} }),
            disconnect: async () => {},
            albums: async () => ({
              albums: [{ ...catalogueEntry("Album de démonstration"), id: "75413011" }],
              next: null,
            }),
          }}
          tidalAlbum={album()}
          onNavigate={(href) =>
            setAlbum(new URLSearchParams(href.split("?")[1]).get("album") ?? undefined)
          }
          audioActive={audioActive()}
          suspendPlayer={suspended()}
          beforePlayerOpen={async (current) => {
            setSuspended(false);
            await Promise.resolve();
            if (current()) setAudioActive(false);
          }}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const contents = () => canvasElement.querySelector(".tidal-album-frame");
    const main = await canvas.findByRole("link", { name: "Album de démonstration" });
    expect(main).toHaveAttribute("href", "#/streaming?album=75413011");
    expect(contents()).toBeNull();
    await userEvent.click(main);
    const panel = canvas.getByRole("region", { name: t("Album TIDAL") });
    expect(panel.closest(".streaming-page")).toBeVisible();
    expect(contents()).toBeNull();
    expect(within(panel).getByRole("link", { name: t("Ouvrir sur TIDAL") })).toHaveAttribute(
      "href",
      "https://tidal.com/browse/album/75413011",
    );
    const activate = within(panel).getByRole("button", { name: t("Afficher le lecteur TIDAL") });
    await userEvent.click(activate);
    expect(contents()).toHaveAttribute("src", "https://embed.tidal.com/albums/75413011");
    expect(contents()).toHaveAttribute("referrerpolicy", "no-referrer");
    const bounds = contents()!.getBoundingClientRect();
    expect(bounds.width).toBeGreaterThan(220);
    expect(bounds.right).toBeLessThanOrEqual(panel.getBoundingClientRect().right + 1);
    const retained = contents();
    await userEvent.click(
      canvas.getByRole("button", { name: "Préparer la lecture locale de test" }),
    );
    expect(contents()).toBe(retained);
    await userEvent.click(
      canvas.getByRole("button", { name: "Confirmer la libération audio de test" }),
    );
    expect(contents()).toBeNull();
    expect(activate).toBeEnabled();
    await userEvent.click(activate);
    expect(contents()).toBeTruthy();
    await userEvent.click(
      within(panel).getByRole("button", { name: t("Retour aux albums TIDAL") }),
    );
    expect(contents()).toBeNull();
    expect(main).toBeVisible();
    canvasElement.dataset.tidalAlbumEmbedChecked = "passed";
  },
};

export const TidalFirstVisit: Story = {
  render: () => {
    let confirm!: () => void;
    const confirmation = new Promise<void>((resolve) => (confirm = resolve));
    return (
      <>
        <button type="button" onClick={confirm}>
          Confirmer le catalogue de test
        </button>
        <StreamingPage
          tidalLibrary={{
            status: async () => ({ connected: true, clientId: "fixture-public-id" }),
            connect: () => ({ finished: Promise.resolve(), cancel: () => {} }),
            disconnect: async () => {},
            albums: async () => {
              await confirmation;
              return { albums: [], next: null };
            },
          }}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const disconnect = canvas.getByRole("button", { name: t("Déconnexion") });
    const connect = canvas.getByRole("button", { name: t("Connexion") });
    await canvas.findByRole("status", { name: t("Chargement du catalogue TIDAL…") });
    expect(disconnect).toBeDisabled();
    expect(connect).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Confirmer le catalogue de test" }));
    await waitFor(() => expect(disconnect).toBeEnabled());
    expect(connect).toBeDisabled();
    canvasElement.dataset.tidalFirstVisitChecked = "passed";
  },
};

type QobuzAccount = NonNullable<Parameters<typeof StreamingPage>[0]["qobuz"]>;

function qobuzFixture(configured: boolean) {
  return {
    status: async () => ({ configured, connected: false }),
    connect: fn<QobuzAccount["connect"]>(() => {
      let cancel!: () => void;
      const finished = new Promise<void>((resolve) => (cancel = resolve));
      return { finished, cancel };
    }),
    disconnect: fn<QobuzAccount["disconnect"]>(async () => {}),
  };
}

export const QobuzAuthorization: Story = {
  args: { qobuz: qobuzFixture(true) },
  play: async ({ args, canvasElement }) => {
    const account = args.qobuz!;
    const card = within(
      within(canvasElement).getByRole("heading", { name: "Qobuz" }).closest("section")!,
    );
    const body = within(canvasElement.ownerDocument.body);
    const connect = card.getByRole("button", { name: t("Connexion") });
    const disconnect = card.getByRole("button", { name: t("Déconnexion") });
    await waitFor(() => expect(connect).toBeEnabled());
    expect(disconnect).toBeDisabled();

    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const cancel = fn();
    mocked(account.connect).mockReturnValueOnce({ finished, cancel });
    await userEvent.click(connect);
    const dialog = await body.findByRole("dialog", { name: t("Connexion à {0}", "Qobuz") });
    expect(dialog).toHaveAccessibleDescription(/Qobuz/);
    const cancelButton = within(dialog).getByRole("button", { name: t("Annuler") });
    expect(cancelButton).toHaveFocus();
    expect(dialog.querySelector("input")).toBeNull();
    await userEvent.click(cancelButton);
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(connect).toBeDisabled();
    finish();
    await waitFor(() => expect(connect).toBeEnabled());
    await waitFor(() => expect(connect).toHaveFocus());
    expect(disconnect).toBeDisabled();

    mocked(account.connect).mockReturnValueOnce({ finished: Promise.resolve(), cancel: fn() });
    await userEvent.click(connect);
    await waitFor(() =>
      expect(card.getByRole("status")).toHaveTextContent(t("Session Qobuz enregistrée")),
    );
    expect(body.queryByRole("dialog")).toBeNull();
    expect(connect).toBeDisabled();
    expect(disconnect).toBeEnabled();
    await userEvent.click(disconnect);
    await waitFor(() => expect(connect).toBeEnabled());
    expect(account.disconnect).toHaveBeenCalledTimes(1);
    expect(disconnect).toBeDisabled();
    canvasElement.dataset.qobuzAuthorizationChecked = "passed";
  },
};

export const QobuzUnconfigured: Story = {
  args: { qobuz: qobuzFixture(false) },
  play: async ({ args, canvasElement }) => {
    const card = within(
      within(canvasElement).getByRole("heading", { name: "Qobuz" }).closest("section")!,
    );
    await card.findByText("Coming Soon", { exact: true });
    expect(card.getByRole("button", { name: t("Connexion") })).toBeDisabled();
    expect(card.getByRole("button", { name: t("Déconnexion") })).toBeDisabled();
    expect(args.qobuz!.connect).not.toHaveBeenCalled();
    expect(within(canvasElement.ownerDocument.body).queryByRole("dialog")).toBeNull();
    canvasElement.dataset.qobuzUnconfiguredChecked = "passed";
  },
};

/** A signed-in catalogue stays usable while an older grant is upgraded or the provider declines. */
export const TidalAccountRights: Story = {
  render: () => {
    let authCalls = 0;
    let reads = 0;
    return (
      <StreamingPage
        tidalLibrary={{
          status: async () => ({ connected: true, clientId: "fixture-rights" }),
          albums: async () => ({ albums: [], next: null }),
          disconnect: async () => {},
          connect: () => {
            authCalls++;
            if (authCalls === 1) {
              let cancel!: () => void;
              const finished = new Promise<void>((_, reject) => {
                cancel = () => reject(new Error("Annulation fictive"));
              });
              return { finished, cancel };
            }
            return {
              finished:
                authCalls === 2
                  ? Promise.reject(new Error("Autorisation fictive refusée"))
                  : Promise.resolve(),
              cancel: () => {},
            };
          },
          entitlements: async () => {
            reads++;
            if (reads === 1) return { status: "consentRequired" };
            if (reads === 2) return { status: "reported", music: true, dj: false };
            if (reads === 3) return { status: "unavailable" };
            return { status: "reported", music: false, dj: false };
          },
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const doc = within(canvasElement.ownerDocument.body);
    const card = within(canvas.getByRole("heading", { name: "TIDAL" }).closest("section")!);
    const check = await card.findByRole("button", { name: t("Vérifier les droits du compte") });
    expect(card.getByRole("status").textContent).toBe("");
    const signIn = card.getByRole("button", { name: t("Connexion") });
    const signOut = card.getByRole("button", { name: t("Déconnexion") });
    expect(signIn).toBeDisabled();
    expect(signOut).toBeEnabled();
    await userEvent.click(check);
    await card.findByText(
      t("TIDAL demande votre autorisation pour consulter les droits du compte."),
    );
    const reauthorize = () =>
      card.getByRole("button", { name: t("Autoriser la vérification des droits") });
    for (const state of ["cancel", "denied", "granted"]) {
      await userEvent.click(reauthorize());
      const dialog = within(
        await doc.findByRole("dialog", { name: t("Autoriser la vérification des droits") }),
      );
      expect(dialog.getByRole("textbox", { name: t("Client ID") })).toHaveValue("fixture-rights");
      await userEvent.click(dialog.getByRole("button", { name: t("Continuer sur TIDAL") }));
      if (state === "cancel") {
        await userEvent.click(await dialog.findByRole("button", { name: t("Annuler") }));
      } else {
        if (state === "denied")
          expect(await dialog.findByRole("alert")).toHaveTextContent(
            "Autorisation fictive refusée",
          );
        else await dialog.findByText(t("Autorisation TIDAL terminée."));
        await userEvent.click(dialog.getByRole("button", { name: t("Fermer") }));
      }
      await waitFor(() => expect(doc.queryByRole("dialog")).toBeNull());
      expect(signIn).toBeDisabled();
      expect(signOut).toBeEnabled();
      if (state !== "granted") {
        expect(reauthorize()).toBeEnabled();
        expect(
          canvas.getByRole("region", { name: t("Albums enregistrés sur TIDAL") }),
        ).toBeVisible();
      }
    }
    await waitFor(() =>
      expect(card.getByRole("status")).toHaveTextContent(
        t("Droits signalés par TIDAL : {0}.", t("Musique")),
      ),
    );
    expect(card.getByRole("status")).toHaveTextContent(
      t("La lecture intégrale dépend aussi des droits du lecteur TIDAL."),
    );
    await userEvent.click(check);
    await card.findByText(t("TIDAL ne fournit pas ce diagnostic pour le moment."));
    expect(
      card.queryByText(t("Aucun droit Musique ou DJ signalé par TIDAL."), { exact: false }),
    ).toBeNull();
    await userEvent.click(check);
    await waitFor(() =>
      expect(card.getByRole("status")).toHaveTextContent(
        t("Aucun droit Musique ou DJ signalé par TIDAL."),
      ),
    );
    const box = check.getBoundingClientRect();
    const parent = check.closest(".settings-card")!.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(parent.left);
    expect(box.right).toBeLessThanOrEqual(parent.right);
    canvasElement.dataset.tidalRightsChecked = "passed";
  },
};
