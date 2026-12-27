import notificationStyles from "../../../src/styles/notifications.css?inline";
import { AudioScene } from "../../../src/components/AudioScene";
import { Icon } from "../../../src/components/Icon";
import { HomeHeaderAvatarView } from "../../../src/components/HomeHeaderAvatarView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, onMount, onCleanup, Show } from "solid-js";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";
import {
  NotificationProvider,
  useNotifications,
} from "../../../src/components/NotificationProvider";
import { NotificationBell, NotificationToasts } from "../../../src/components/NotificationCenter";
import { Feedback } from "../../../src/components/Feedback";
import { t } from "../../../src/i18n";

function Modal(props: { close: () => void }) {
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <dialog
      ref={(element) => {
        dialog = element;
      }}
      class="confirmation-dialog"
      aria-label="Association"
      onCancel={props.close}
    >
      <h2>Association</h2>
      <Feedback error message="Code d’association invalide." />
      <button onClick={props.close}>Fermer l’association</button>
    </dialog>
  );
}
function Controls(props: { switchOwner: () => void }) {
  const center = useNotifications()!;
  const [message, setMessage] = createSignal("");
  const [visible, setVisible] = createSignal(true);
  const [modal, setModal] = createSignal(false);
  let sequence = 0;
  return (
    <>
      <header class="topbar">
        <span style={{ flex: 1 }}>Phémios</span>
        <a class="server-button settings-button" href="#/settings" aria-label={t("Paramètres")}>
          <Icon name="gear" />
        </a>
        <NotificationBell />
        <HomeHeaderAvatarView name="Compte de démonstration" />
      </header>
      <main>
        <div class="page">
          <h1>Bibliothèque</h1>
          <button
            onClick={() => setMessage("Le téléviseur ne répond plus.\nHTTP : aucun fragment reçu.")}
          >
            Provoquer une erreur
          </button>
          <button onClick={() => setVisible(false)}>Changer de vue</button>
          <button
            onClick={() =>
              center.publish({
                kind: "info",
                title: "Collections",
                message: "Collection enregistrée.",
              })
            }
          >
            Confirmer une action
          </button>
          <button
            onClick={() =>
              center.publish({ kind: "info", title: "Lecture", message: `Message ${++sequence}` })
            }
          >
            Ajouter un message distinct
          </button>
          <button onClick={() => setModal(true)}>Associer un récepteur</button>
          <button onClick={props.switchOwner}>Changer de compte</button>
          <button
            onClick={() => {
              for (let i = 0; i < 55; i++)
                center.publish({
                  kind: "error",
                  title: "Lecture",
                  message: `Erreur de lecture ${i}`,
                });
            }}
          >
            Créer 55 messages
          </button>
          <Show when={visible()}>
            <Feedback error title="AirPlay" message={message()} />
          </Show>
          <output data-testid="history-count">{center.entries().length}</output>
        </div>
      </main>
      <footer class="player-bar" data-testid="notification-footer">
        Lecture
      </footer>
      <Show when={modal()}>
        <Modal close={() => setModal(false)} />
      </Show>
      <NotificationToasts />
    </>
  );
}
function Fixture() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
  const [owner, setOwner] = createSignal("alice");
  return (
    <NotificationProvider owner={owner()} storage={storage}>
      <div class="app sidebar-hidden">
        <style>{notificationStyles}</style>
        <Controls switchOwner={() => setOwner(owner() === "alice" ? "bob" : "alice")} />
      </div>
    </NotificationProvider>
  );
}
const meta = {
  title: "Shell/Notifications",
  component: Fixture,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Fixture>;
export default meta;
type Story = StoryObj<typeof meta>;
export const History: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = canvas.getByRole("heading", { name: "Bibliothèque" });
    const before = heading.getBoundingClientRect().top;
    await userEvent.click(canvas.getByRole("button", { name: "Provoquer une erreur" }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(1),
    );
    const toast = canvasElement.querySelector(".notification-toasts")!.getBoundingClientRect();
    const footer = canvas.getByTestId("notification-footer").getBoundingClientRect();
    expect(toast.bottom).toBeLessThanOrEqual(footer.top - 11);
    expect(toast.right).toBeLessThanOrEqual(window.innerWidth - 15);
    expect(toast.left).toBeGreaterThanOrEqual(0);
    expect(heading.getBoundingClientRect().top).toBe(before);
    expect(canvasElement.querySelector("main .feedback")).toBeNull();
    const retainedToast = canvasElement.querySelector(".notification-toast")!;
    await userEvent.click(canvas.getByRole("button", { name: t("Messages") }));
    expect(retainedToast.isConnected).toBe(true);
    await userEvent.click(
      canvas.getByRole("dialog", { name: t("Messages") }).querySelector("button")!,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Changer de vue" }));
    expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: t("Masquer la notification") }));
    expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(0);
    const bell = canvas.getByRole("button", { name: t("Messages") });
    await userEvent.click(bell);
    const panel = canvas.getByRole("dialog", { name: t("Messages") });
    expect(within(panel).getByText("Le téléviseur ne répond plus.")).toBeVisible();
    expect(panel.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    expect(panel.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
    expect(panel.getBoundingClientRect().bottom).toBeLessThanOrEqual(footer.top - 11);
    expect(panel.getBoundingClientRect().height).toBeGreaterThan(window.innerHeight / 2);
    const detail = within(panel).getByText(t("Détails"));
    await userEvent.click(detail);
    expect(getComputedStyle(detail).outlineStyle).toBe("none");
    expect(getComputedStyle(detail).borderTopWidth).toBe("1px");
    expect(within(panel).getByText(/HTTP : aucun fragment reçu/)).toBeVisible();
    // userEvent cannot invoke the browser’s native popover Escape default action.
    await userEvent.click(within(panel).getByRole("button", { name: t("Fermer") }));
    await waitFor(() => expect(bell).toHaveAttribute("aria-expanded", "false"));
    expect(bell).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Changer de compte" }));
    expect(canvas.getByTestId("history-count")).toHaveTextContent("0");
    await userEvent.click(canvas.getByRole("button", { name: "Changer de compte" }));
    expect(canvas.getByTestId("history-count")).toHaveTextContent("1");
    expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(0);
    await userEvent.click(bell);
    await userEvent.click(within(panel).getByRole("button", { name: t("Effacer l’historique") }));
    expect(within(panel).getByText(t("Aucun message pour le moment."))).toBeVisible();
    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: t("Fermer") })).toHaveFocus(),
    );
  },
};
export const ErrorsOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toasts = () => canvasElement.querySelectorAll(".notification-toast");
    const confirm = canvas.getByRole("button", { name: "Confirmer une action" });
    await userEvent.click(confirm);
    await waitFor(() => expect(toasts()).toHaveLength(1));
    await userEvent.click(canvas.getByRole("button", { name: t("Messages") }));
    const panel = canvas.getByRole("dialog", { name: t("Messages") });
    const choice = within(panel).getByRole("checkbox", {
      name: t("Afficher les confirmations à l’écran"),
    });
    expect(choice).toBeChecked();
    await userEvent.click(choice);
    expect(choice).not.toBeChecked();
    expect(toasts()).toHaveLength(0);
    const bounds = panel.getBoundingClientRect(),
      row = choice.closest("label")!.getBoundingClientRect();
    expect(row.left).toBeGreaterThanOrEqual(bounds.left);
    expect(row.right).toBeLessThanOrEqual(bounds.right);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    await userEvent.click(within(panel).getByRole("button", { name: t("Fermer") }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter un message distinct" }));
    expect(canvas.getByTestId("history-count")).toHaveTextContent("2");
    expect(toasts()).toHaveLength(0);
    expect(canvasElement.querySelector(".notification-count")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Provoquer une erreur" }));
    await waitFor(() => expect(toasts()).toHaveLength(1));
  },
};
export const BoundAndModal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer 55 messages" }));
    expect(canvas.getByTestId("history-count")).toHaveTextContent("50");
    expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(3);
    await userEvent.click(canvas.getByRole("button", { name: "Associer un récepteur" }));
    const modal = canvas.getByRole("dialog", { name: "Association" });
    expect(within(modal).getByRole("alert")).toHaveTextContent("Code d’association invalide.");
    await waitFor(() =>
      expect(canvasElement.querySelector(".notification-toasts")).not.toBeVisible(),
    );
    await userEvent.click(within(modal).getByRole("button", { name: "Fermer l’association" }));
    await waitFor(() => expect(canvasElement.querySelector(".notification-toasts")).toBeVisible());
    expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(3);
  },
};

export const Appearance: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Confirmer une action" }));
    const toast = canvasElement.querySelector(".notification-toast")!;
    expect(within(toast as HTMLElement).queryByText(t("Détails"))).toBeNull();
    expect(
      within(toast as HTMLElement).getByRole("button", { name: t("Copier le message") }),
    ).toBeVisible();
    const bell = canvas.getByRole("button", { name: t("Messages") });
    expect(getComputedStyle(bell).borderTopWidth).toBe("0px");
    const settings = canvas.getByRole("link", { name: t("Paramètres") }).getBoundingClientRect();
    const home = canvas.getByRole("link", { name: t("Accueil") }).getBoundingClientRect();
    expect(settings.right).toBeLessThan(bell.getBoundingClientRect().left);
    expect(bell.getBoundingClientRect().right).toBeLessThan(home.left);
    const body = toast.querySelector(".notification-body")!;
    const copy = within(body as HTMLElement).getByRole("button", { name: t("Copier le message") });
    expect(
      Math.abs(
        copy.getBoundingClientRect().top - body.querySelector("p")!.getBoundingClientRect().top,
      ),
    ).toBeLessThan(1);
    await userEvent.click(bell);
    const panel = canvas.getByRole("dialog", { name: t("Messages") });
    const close = within(panel).getByRole("button", { name: t("Fermer") });
    const historyCopy = within(panel).getByRole("button", { name: t("Copier le message") });
    expect(getComputedStyle(historyCopy).borderTopWidth).toBe("0px");
    expect(bell).toHaveFocus();
    expect(getComputedStyle(close).borderTopWidth).toBe("0px");
    expect(getComputedStyle(close).outlineStyle).toBe("none");
    expect(getComputedStyle(close).boxShadow).toBe("none");
    expect(close.getBoundingClientRect().width).toBe(28);
    expect(close.getBoundingClientRect().height).toBe(28);
    const swatch = document.createElement("span");
    swatch.style.color = "var(--text)";
    canvasElement.append(swatch);
    expect(getComputedStyle(close).color).toBe(getComputedStyle(swatch).color);
    swatch.remove();
    canvasElement.dataset.notificationAppearanceChecked = "passed";
  },
};
export const TimedError: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Provoquer une erreur" }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(1),
    );
    await waitFor(
      () => expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(0),
      { timeout: 5500 },
    );
    expect(canvas.getByTestId("history-count")).toHaveTextContent("1");
  },
};
function CollidingOwners() {
  const data = new Map<string, string>();
  for (const owner of ["alice", "bob"])
    data.set(
      "phemios.messages.v1:" + encodeURIComponent(owner),
      JSON.stringify({
        version: 1,
        owner,
        entries: [
          {
            id: "same-persisted-id",
            kind: "error",
            title: "AirPlay",
            message: owner + " private message\nTechnical detail",
            at: 1700000000000,
            count: 1,
            read: false,
          },
        ],
      }),
    );
  const [owner, setOwner] = createSignal("alice");
  return (
    <NotificationProvider
      owner={owner()}
      storage={{
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => {
          data.set(key, value);
        },
      }}
    >
      <div class="app sidebar-hidden">
        <style>{notificationStyles}</style>
        <Controls switchOwner={() => setOwner(owner() === "alice" ? "bob" : "alice")} />
      </div>
    </NotificationProvider>
  );
}
export const AccountSwitch: Story = {
  render: () => <CollidingOwners />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bell = canvas.getByRole("button", { name: t("Messages") });
    await userEvent.click(bell);
    const panel = canvas.getByRole("dialog", { name: t("Messages") });
    await userEvent.click(within(panel).getByText(t("Détails")));
    expect(within(panel).getByText(/alice private message/, { selector: "pre" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Changer de compte" }));
    await waitFor(() => expect(bell).toHaveAttribute("aria-expanded", "false"));
    await userEvent.click(bell);
    expect(within(panel).queryByText(/alice private message/)).toBeNull();
    expect(within(panel).getByText("bob private message")).toBeVisible();
    expect(panel.querySelector("details")!.open).toBe(false);
    await userEvent.click(within(panel).getByRole("button", { name: t("Fermer") }));
    panel.dispatchEvent(new ToggleEvent("toggle", { oldState: "closed", newState: "open" }));
    expect(bell).toHaveAttribute("aria-expanded", "false");
  },
};

export const CopyOwnership: Story = {
  render: () => <CollidingOwners />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const pending: { text: string; resolve: () => void; reject: (reason: Error) => void }[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) =>
          new Promise<void>((resolve, reject) => pending.push({ text, resolve, reject })),
      },
    });
    try {
      const bell = canvas.getByRole("button", { name: t("Messages") });
      await userEvent.click(bell);
      let panel = canvas.getByRole("dialog", { name: t("Messages") });
      await userEvent.click(within(panel).getByRole("button", { name: t("Copier le message") }));
      expect(pending[0]!.text).toBe("alice private message\nTechnical detail");
      await userEvent.click(canvas.getByRole("button", { name: "Changer de compte" }));
      await userEvent.click(bell);
      panel = canvas.getByRole("dialog", { name: t("Messages") });
      pending[0]!.reject(Error("Old clipboard failure"));
      await Promise.resolve();
      expect(within(panel).queryByRole("alert")).toBeNull();
      const copy = within(panel).getByRole("button", { name: t("Copier le message") });
      const glyph = () => copy.querySelector("svg")!.innerHTML;
      const originalGlyph = glyph();
      await userEvent.click(copy);
      await userEvent.click(copy);
      expect(glyph()).toBe(originalGlyph);
      pending[2]!.resolve();
      await waitFor(() => expect(glyph()).not.toBe(originalGlyph));
      expect(copy).toHaveFocus();
      pending[1]!.reject(Error("Older same-account copy"));
      await Promise.resolve();
      expect(within(panel).queryByRole("alert")).toBeNull();
      expect(pending[2]!.text).toBe("bob private message\nTechnical detail");
      await waitFor(() => expect(glyph()).toBe(originalGlyph), { timeout: 3500 });
      canvasElement.dataset.notificationCopyChecked = "passed";
    } finally {
      if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  },
};

export const WithoutPopover: Story = {
  render: () => {
    onMount(() => {
      const elements = document.querySelectorAll(".notification-history, .notification-toasts");
      for (const element of elements)
        for (const name of ["showPopover", "hidePopover"])
          Object.defineProperty(element, name, { configurable: true, value: undefined });
      onCleanup(() => {
        for (const element of elements)
          for (const name of ["showPopover", "hidePopover"]) Reflect.deleteProperty(element, name);
      });
    });
    return <Fixture />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bell = canvas.getByRole("button", { name: t("Messages") });
    await userEvent.click(canvas.getByRole("button", { name: "Confirmer une action" }));
    await userEvent.click(bell);
    const panel = canvas.getByRole("dialog", { name: t("Messages") });
    expect(panel).toBeVisible();
    const close = within(panel).getByRole("button", { name: t("Fermer") });
    await waitFor(() => expect(close).toHaveFocus());
    // The nonmodal panel must also close when focus has returned to the page.
    canvas.getByRole("button", { name: "Confirmer une action" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(bell).toHaveFocus();
    await userEvent.click(bell);
    await userEvent.click(within(panel).getByRole("button", { name: t("Effacer l’historique") }));
    expect(canvasElement.querySelectorAll(".notification-toast")).toHaveLength(0);
    expect(within(panel).getByText(t("Aucun message pour le moment."))).toBeVisible();
    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: t("Fermer") })).toHaveFocus(),
    );
    await userEvent.click(close);
    const switcher = canvas.getByRole("button", { name: "Changer de compte" });
    switcher.focus();
    bell.click();
    switcher.click();
    await Promise.resolve();
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(switcher).toHaveFocus();
    canvasElement.dataset.notificationFallbackChecked = "passed";
  },
};

export const FocusedOverflow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = canvas.getByRole("button", { name: "Ajouter un message distinct" });
    for (let index = 0; index < 3; index++) await userEvent.click(add);
    const region = canvas.getByRole("region", { name: t("Notifications") });
    const copies = () => within(region).getAllByRole("button", { name: t("Copier le message") });
    const removed = copies()[0]!;
    removed.focus();
    add.click();
    await Promise.resolve();
    expect(removed.isConnected).toBe(false);
    expect(copies()).toHaveLength(3);
    expect(copies()[0]).toHaveFocus();
    expect(canvas.getByTestId("history-count")).toHaveTextContent("4");
    add.focus();
    add.click();
    await Promise.resolve();
    expect(add).toHaveFocus();
    // Owner replacement must retire a queued restoration before touching the new view.
    copies()[0]!.focus();
    add.click();
    const switcher = canvas.getByRole("button", { name: "Changer de compte" });
    switcher.focus();
    switcher.click();
    await Promise.resolve();
    expect(switcher).toHaveFocus();
    expect(canvas.getByTestId("history-count")).toHaveTextContent("0");
    add.click();
    const lastCopy = copies()[0]!;
    lastCopy.focus();
    within(region)
      .getByRole("button", { name: t("Masquer la notification") })
      .click();
    await Promise.resolve();
    expect(lastCopy.isConnected).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.isConnected).toBe(true);
    canvasElement.dataset.notificationOverflowChecked = "passed";
  },
};

/** The native popover and the real interactive Playback canvas share one focus host. */
export const PlaybackFocus: Story = {
  render: () => {
    const [orientation, setOrientation] = createSignal<readonly [number, number]>([0, 0]);
    return (
      <NotificationProvider
        owner="playback-fixture"
        storage={{ getItem: () => null, setItem: () => {} }}
      >
        <div class="app sidebar-hidden" data-playback-yaw={orientation()[0]}>
          <style>{notificationStyles}</style>
          <header class="topbar">
            <span>Lecture</span>
            <NotificationBell />
          </header>
          <main>
            <div class="playback-page">
              <div class="playback-visuals">
                <AudioScene
                  scene="floating"
                  playing={false}
                  levels={[0.3, 0.7, 0.2, 0.6]}
                  orientation={orientation()}
                  onOrientation={setOrientation}
                />
              </div>
            </div>
          </main>
          <footer class="player-bar">Lecture</footer>
        </div>
      </NotificationProvider>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bell = canvas.getByRole("button", { name: t("Messages") });
    const scene = canvasElement.querySelector("canvas")!;
    await userEvent.click(bell);
    const panel = canvas.getByRole("dialog", { name: t("Messages") });
    await userEvent.click(within(panel).getByRole("button", { name: t("Fermer") }));
    expect(bell).toHaveFocus();
    // Pointer focus belongs to the browser's native mousedown, rather than a cancelled pointerdown.
    expect(await fireEvent.pointerDown(scene, { button: 0, pointerId: 1 })).toBe(true);
    await fireEvent.pointerUp(scene, { pointerId: 1 });
    await userEvent.click(scene);
    expect(scene).toHaveFocus();
    expect(getComputedStyle(scene).outlineStyle).toBe("none");
    await userEvent.keyboard("{ArrowRight}");
    expect(getComputedStyle(scene).outlineStyle).toBe("solid");
    const host = canvasElement.querySelector<HTMLElement>("[data-playback-yaw]")!;
    expect(Number(host.dataset.playbackYaw)).toBeGreaterThan(0);
    await userEvent.keyboard("{Home}");
    expect(host.dataset.playbackYaw).toBe("0");
    await userEvent.click(scene);
    expect(getComputedStyle(scene).outlineStyle).toBe("none");
    canvasElement.dataset.playbackMessageFocusChecked = "passed";
  },
};
