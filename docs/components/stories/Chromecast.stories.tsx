import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ChromecastDialog } from "../../../src/components/ChromecastDialog";
import { NetworkAudioSettings } from "../../../src/components/NetworkAudioSettings";
import { t } from "../../../src/i18n";

const address = "192.168.1.10";
function Example(props: { empty: boolean }) {
  const [open, setOpen] = createSignal(true),
    [searched, search] = createSignal(false),
    [fingerprint, inspect] = createSignal<{ key: string; sha256: string }>(),
    [playing, play] = createSignal(false),
    [presented, present] = createSignal(false),
    [processing, setProcessing] = createSignal<"original" | "dsp">("original");
  return (
    <>
      <button onClick={() => setOpen(true)}>Chromecast</button>
      <output data-processing={processing()}>{presented() ? "playback" : ""}</output>
      <Show when={open()}>
        <ChromecastDialog
          presentation="screen"
          onClose={() => setOpen(false)}
          onPresent={() => present(true)}
        >
          <NetworkAudioSettings
            castOnly
            source="server"
            queueSize={2}
            session={{
              server: "https://" + address,
              account: { id: "demo", username: "demo", role: "admin" },
            }}
            audio={{
              devices: () =>
                searched()
                  ? [
                      { name: "Salon", endpoint: "192.168.1.21:8009", protocol: "openhome" },
                      ...(props.empty
                        ? []
                        : [
                            {
                              name: "Salon",
                              endpoint: "192.168.1.22:8009",
                              protocol: "googlecast" as const,
                            },
                          ]),
                    ]
                  : [],
              discoveredBind: () => (searched() ? address : ""),
              busy: () => false,
              pendingStart: () => undefined,
              observation: () => undefined,
              runDevice: () =>
                playing()
                  ? { name: "Salon", endpoint: "192.168.1.22:8009", protocol: "googlecast" }
                  : undefined,
              profiles: () => true,
              processing,
              setProcessing: (value) => {
                if (value === "original" || value === "dsp") setProcessing(value);
              },
              observed: fingerprint,
              enabled: () => true,
              active: playing,
              run: () => (playing() ? { id: 1, status: "running" } : undefined),
              error: () => "",
              clearError: () => {},
              cancelRead: () => {},
              addSlimproto: async () => {},
              discover: async () => {
                search(true);
              },
              inspect: async (key) => {
                inspect({ key, sha256: "a".repeat(64) });
              },
              start: async () => {
                play(true);
              },
              stop: async () => {
                play(false);
              },
            }}
          />
        </ChromecastDialog>
      </Show>
    </>
  );
}
const meta = {
  title: "Media/Chromecast",
  component: Example,
  args: { empty: false },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playback: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body),
      modal = page.getByRole("dialog", { name: "Chromecast" }),
      dialog = within(modal);
    expect(dialog.queryByText(t("Ajouter un lecteur SlimProto"))).toBeNull();
    expect(dialog.queryByRole("combobox", { name: t("Traitement audio") })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: t("Rechercher des Chromecast") }));
    await userEvent.click(dialog.getByRole("combobox", { name: t("Lecteur réseau") }));
    expect(dialog.queryByRole("option", { name: /OpenHome/ })).toBeNull();
    await userEvent.click(dialog.getByRole("option", { name: "Salon · Chromecast" }));
    const processing = dialog.getByRole("combobox", { name: t("Traitement audio") });
    expect(processing).toHaveTextContent(t("Fichier original"));
    await userEvent.click(processing);
    await userEvent.click(dialog.getByRole("option", { name: t("DSP 64 bits") }));
    expect(processing).toHaveTextContent(t("DSP 64 bits"));
    expect(page.getByRole("status")).not.toHaveTextContent("playback");

    const group = dialog.getByRole("group", { name: t("Diffusion audio vers ce lecteur réseau") });
    expect(group).toContainElement(processing);
    expect(
      dialog
        .getByRole("button", { name: t("Écouter sur le lecteur réseau") })
        .getBoundingClientRect().top,
    ).toBeGreaterThan(group.getBoundingClientRect().bottom);
    const start = dialog.getByRole("button", { name: t("Écouter sur le lecteur réseau") });
    expect(start).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: t("Inspecter le certificat Cast") }));
    await userEvent.click(
      dialog.getByRole("checkbox", {
        name: t("J’ai vérifié cette empreinte sur mon réseau de confiance."),
      }),
    );
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    await userEvent.click(start);
    expect(processing).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: t("Fermer") }));
    await userEvent.click(page.getByRole("button", { name: "Chromecast" }));
    const resumed = within(page.getByRole("dialog", { name: "Chromecast" }));
    expect(resumed.getByRole("combobox", { name: t("Lecteur réseau") })).toHaveTextContent(
      "Salon · Chromecast",
    );
    await userEvent.click(resumed.getByRole("button", { name: t("Arrêter le lecteur réseau") }));
    await userEvent.click(resumed.getByRole("button", { name: t("Présenter la vue Lecture") }));
    expect(page.queryByRole("dialog")).toBeNull();
    expect(page.getByRole("status")).toHaveTextContent("playback");
    await userEvent.click(page.getByRole("button", { name: "Chromecast" }));
    canvasElement.dataset.networkProcessingChecked = "passed";
  },
};
export const NoReceiver: Story = {
  args: { empty: true },
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog", { name: "Chromecast" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: t("Rechercher des Chromecast") }));
    expect(
      await dialog.findByText(t("Aucun Chromecast trouvé sur le réseau d’Aède.")),
    ).toBeVisible();
    expect(dialog.getByRole("combobox", { name: t("Lecteur réseau") })).toBeDisabled();
  },
};
