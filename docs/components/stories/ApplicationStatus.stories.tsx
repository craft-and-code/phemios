import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ApplicationStatusView } from "../../../src/components/ApplicationStatusView";
import { DiagnosticControls } from "../../../src/components/DiagnosticControls";
import { RefreshButton } from "../../../src/components/RefreshButton";

const meta = { title: "Diagnostic/ApplicationStatus" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ConnectedAndOffline: Story = {
  render: () => {
    const [connected, setConnected] = createSignal(true);
    return (
      <section class="page result-page doctor-page doctor-report">
        <header class="doctor-report-heading">
          <h1 class="page-title">État de l’application</h1>
        </header>
        <div class="doctor-report-stack doctor-application">
          <ApplicationStatusView
            runtime={{ name: "Phémios", native: true, bridgeVersion: 1, version: "0.3.1" }}
            runtimeError=""
            source={connected() ? "Local" : undefined}
            role="admin"
            connection={
              connected()
                ? {
                    api: 1,
                    catalogLoaded: true,
                    checkedAt: Date.UTC(2026, 10, 13, 17),
                    versions: { aede: "0.7.5", flaccompagnon: "0.10.0" },
                    capabilities: ["fingerprint_job"],
                  }
                : undefined
            }
            checking={false}
            connectionError=""
            lastSync={connected() ? Date.UTC(2026, 10, 13, 16, 45) : undefined}
            refresh={
              <RefreshButton
                label="Actualiser l’état de l’application"
                busy={false}
                onRefresh={() => {}}
              />
            }
          />
          <DiagnosticControls available onExport={() => {}} onClear={() => {}} />
          <button type="button" onClick={() => setConnected(!connected())}>
            Changer la connexion de test
          </button>
        </div>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("region", { name: "Versions et synchronisation" });
    const journal = canvas.getByRole("region", { name: "Journaux de l’application" });
    expect(status.getBoundingClientRect().bottom).toBeLessThan(journal.getBoundingClientRect().top);
    expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth + 1);
    const heading = within(status).getByRole("heading", { name: "Versions et synchronisation" });
    const refresh = within(status).getByRole("button", {
      name: "Actualiser l’état de l’application",
    });
    expect(heading.getBoundingClientRect().right).toBeLessThan(
      refresh.getBoundingClientRect().left,
    );
    expect(heading.getBoundingClientRect().top).toBeLessThan(
      refresh.getBoundingClientRect().bottom,
    );
    const card = within(status);
    expect(card.getByText("0.3.1 · Application native")).toBeVisible();
    expect(card.getByText("Local · 0.7.5")).toBeVisible();
    expect(status.querySelector("time")).toHaveAttribute("datetime", "2026-11-13T16:45:00.000Z");
    expect(card.getByText("Labels sans logo")).toBeVisible();
    expect(card.getByText("Suppression groupée des données à réassocier")).toBeVisible();
    expect(card.queryByText("Calcul des empreintes Chromaprint")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Changer la connexion de test" }));
    expect(card.getByText("Aucune connexion à Aède")).toBeVisible();
    expect(card.queryByText("Local · 0.7.5")).toBeNull();
    expect(card.queryByText("Labels sans logo")).toBeNull();
    expect(card.queryByRole("button", { name: "Actualiser l’état de l’application" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Changer la connexion de test" }));
    expect(card.getByText("Local · 0.7.5")).toBeVisible();
    canvasElement.dataset.applicationStatusChecked = "passed";
  },
};
