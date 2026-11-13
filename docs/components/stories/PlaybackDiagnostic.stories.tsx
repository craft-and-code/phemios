import { ConnectionProbeView } from "../../../src/components/ConnectionProbeView";
import { createConnectionProbe } from "../../../src/library/connection-probe";
import { diagnosticOwner } from "../../../src/library/diagnostic-read-test-fixtures";
import type { requestAede } from "../../../src/platform/desktop";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMemo, createSignal } from "solid-js";
import { t } from "../../../src/i18n";
import hostCss from "../../../src/styles/statistics.css?raw";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { PlaybackDiagnosticView } from "../../../src/components/PlaybackDiagnosticView";
import { ActionButton } from "../../../src/components/ActionButton";
import { playbackDiagnostic } from "../../../src/library/playback-diagnostic";
import { lastPlaybackDiagnosticFailure } from "../../../src/library/playback-diagnostic-failure";
import {
  diagnosticInput,
  diagnosticEvidence,
} from "../../../src/library/playback-diagnostic-test-fixtures";

function Example(props: {
  scenario: "playing" | "offline" | "legacy" | "radio";
  partial?: boolean;
  network?: boolean;
}) {
  const [updates, setUpdates] = createSignal(0);
  const owner = diagnosticOwner("fixture");
  const probe = createConnectionProbe(
    () => (props.network ? { owner, source: "server" } : false),
    (async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { id: owner.account.id, enabled: true };
    }) as typeof requestAede,
  );

  const input = createMemo(() => {
    const value = diagnosticInput();
    value.selectedPolicy = "dsp";
    if (props.network) value.source = t("Serveur");
    if (props.scenario !== "offline")
      value.connection = {
        api: 1,
        catalogLoaded: true,
        versions: { aede: "0.7.5", flaccompagnon: "0.10.0" },
        checkedAt: 1700000000000,
      };
    else value.connectionError = t("Impossible de joindre Aède.");
    if (props.scenario !== "offline")
      value.state = {
        ...value.state,
        status: "playing",
        policy: "dsp",
        transport: "pcm",
        dsp_processing_active: true,
        sample_rate: 48000,
        playback_evidence: diagnosticEvidence(),
      };
    if (value.state.playback_evidence?.output)
      value.state.playback_evidence.output.underrun_frames = updates();
    if (props.scenario === "legacy") {
      delete value.state.playback_evidence;
      delete value.state.policy;
      delete value.state.dsp_processing_active;
    }
    if (props.scenario === "radio")
      value.external = { name: "Radio", status: "playing", error: "" };
    value.outputName =
      "Interface audio au nom particulièrement long pour vérifier son retour à la ligne";
    return value;
  });
  return (
    <PlaybackDiagnosticView
      sections={playbackDiagnostic(input())}
      connectionTest={
        props.network ? (
          <ConnectionProbeView
            result={probe.result()}
            error={probe.error()}
            running={probe.running()}
            pending={probe.pending()}
            progress={probe.progress()}
            onRun={probe.run}
            onCancel={probe.cancel}
          />
        ) : undefined
      }
      runtimeLabel={`Phémios 0.3.1 · ${t("Application native")}`}
      journalNotice={
        props.partial
          ? t("Le journal est partiel : certains événements n’ont pas été conservés.")
          : undefined
      }
      controls={
        <ActionButton icon="refresh" onClick={() => setUpdates((n) => n + 1)}>
          {t("Actualiser les observations")}
        </ActionButton>
      }
      failure={lastPlaybackDiagnosticFailure([
        { at: 1700000000000, event: { category: "http", status: 503, code: "request_limit" } },
      ])}
    />
  );
}
const meta = {
  title: "Diagnostic/Playback",
  component: Example,
  args: { scenario: "playing" },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      sections = [...canvasElement.querySelectorAll(".playback-diagnostic-section")];
    expect(sections).toHaveLength(4);
    const cards = [...sections, canvas.getByRole("region", { name: t("Dernier refus technique") })];
    for (const [index, card] of cards.entries()) {
      const bounds = card.getBoundingClientRect();
      const title = card.querySelector("h2")!.getBoundingClientRect();
      const first = card.firstElementChild!.getBoundingClientRect();
      const description = card.querySelector(":scope > p")!.getBoundingClientRect();
      expect(title.top - bounds.top).toBeCloseTo(17);
      expect(title.left - bounds.left).toBeCloseTo(17);
      expect(description.top - first.bottom).toBeCloseTo(8);
      if (index > 0)
        expect(bounds.top - cards[index - 1]!.getBoundingClientRect().bottom).toBeCloseTo(16);
    }

    expect(canvas.getByRole("region", { name: t("Connexion à Aède") })).toHaveTextContent(
      t("Serveur joignable, session confirmée et bibliothèque chargée."),
    );
    expect(canvas.getByRole("region", { name: t("Sortie audio et tampons") })).toHaveTextContent(
      "0 / 500 ms",
    );
    const row = sections[3]!;
    await userEvent.click(canvas.getByRole("button", { name: t("Actualiser les observations") }));
    expect(canvasElement.querySelectorAll(".playback-diagnostic-section")[3]).toBe(row);
    expect(row).toHaveTextContent(t("Des interruptions ont été observées sur ce flux."));
    expect(canvas.getByRole("link", { name: t("Ouvrir le journal technique") })).toHaveAttribute(
      "href",
      "#/settings/diagnostics",
    );
    for (const section of sections) {
      expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth + 1);
      const bounds = section.getBoundingClientRect();
      for (const pair of section.querySelectorAll("dl > div")) {
        const label = pair.querySelector("dt")!.getBoundingClientRect();
        const value = pair.querySelector("dd")!.getBoundingClientRect();
        expect(value.top - label.bottom).toBeGreaterThanOrEqual(3);
      }
      for (const child of section.querySelectorAll("dt, dd")) {
        const box = child.getBoundingClientRect();
        expect(box.left).toBeGreaterThanOrEqual(bounds.left);
        expect(box.right).toBeLessThanOrEqual(bounds.right);
      }
    }
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.playbackDiagnosticChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Playing,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
export const Offline: Story = {
  args: { scenario: "offline" },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: t("Connexion à Aède") })).toHaveTextContent(
      "Impossible de joindre Aède.",
    );
    expect(canvas.getByRole("region", { name: t("Sortie audio et tampons") })).toHaveTextContent(
      "Aucune mesure de sortie",
    );
    expect(canvas.queryByText(t("Mesures techniques de la lecture"))).toBeNull();
    canvasElement.dataset.playbackDiagnosticChecked = "passed";
  },
};
export const Legacy: Story = {
  args: { scenario: "legacy" },
  play: ({ canvasElement }) => {
    expect(
      within(canvasElement).getByRole("region", { name: t("Sortie audio et tampons") }),
    ).toHaveTextContent(t("Ce moteur ne fournit pas de mesure des tampons pour cette route."));
    canvasElement.dataset.playbackDiagnosticChecked = "passed";
  },
};
export const Radio: Story = {
  args: { scenario: "radio" },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: t("Source et décodage") })).toHaveTextContent(
      "Radio",
    );
    expect(canvas.getByRole("region", { name: t("Sortie audio et tampons") })).toHaveTextContent(
      "n’est pas mesurée",
    );
    canvasElement.dataset.playbackDiagnosticChecked = "passed";
  },
};

export const LateHostStyles: Story = {
  ...Playing,
  render: (args) => (
    <>
      <Example {...args} />
      <style>{hostCss}</style>
    </>
  ),
};

export const English: Story = { ...Playing, globals: { language: "en" } };

export const PartialJournal: Story = {
  args: { partial: true },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      canvas.getByText(t("Le journal est partiel : certains événements n’ont pas été conservés.")),
    ).toBeVisible();
    expect(canvas.getByText("request_limit")).toBeVisible();
    canvasElement.dataset.playbackDiagnosticChecked = "passed";
  },
};

export const NetworkTest: Story = {
  args: { network: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText(t("Temps de réponse médian"))).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: t("Tester la connexion") }));
    expect(canvas.getByRole("button", { name: t("Arrêter le test") })).toBeEnabled();
    await waitFor(
      () => expect(canvas.getByText(t("Toutes les requêtes envoyées ont réussi."))).toBeVisible(),
      { timeout: 10000 },
    );
    expect(canvas.getByText("8 / 8")).toBeVisible();
    for (const pair of canvasElement.querySelectorAll(".connection-probe dl > div")) {
      const label = pair.querySelector("dt")!.getBoundingClientRect(),
        value = pair.querySelector("dd")!.getBoundingClientRect();
      expect(value.top - label.bottom).toBeGreaterThanOrEqual(3);
    }
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.playbackDiagnosticChecked = "passed";
  },
};
export const NetworkNarrow: Story = { ...NetworkTest, decorators: Narrow.decorators! };
export const NetworkEnglish: Story = { ...NetworkTest, globals: { language: "en" } };
