import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { EacReport } from "../../../src/components/EacReport";
import { eacFixture } from "../../../src/library/eac-test-fixtures";
const meta = {
  title: "Library/EacReport",
  component: EacReport,
  args: {
    report: eacFixture(),
    busy: false,
    canVerify: true,
    error: "",
    onVerify: () => {},
    onCancel: () => {},
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof EacReport>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Checked: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("Contrôle d’extraction du CD"));
    expect(c.getByText("MD5 audio FLAC")).toBeVisible();
    expect(c.queryByText("Présente, non validée")).toBeNull();
    const button = c.getByRole("button", { name: "Vérifier les fichiers" }),
      panel = c.getByText("Contrôle d’extraction du CD").closest("details")!;
    expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(36);
    expect(panel.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvasElement.getBoundingClientRect().right + 1,
    );
  },
};
export const Narrow: Story = {
  ...Checked,
  render: (args) => (
    <div style={{ width: "360px", "max-width": "100%" }}>
      <EacReport {...args} />
    </div>
  ),
};
export const Verification: Story = {
  render: () => {
    const [busy, setBusy] = createSignal(false);
    return (
      <EacReport
        report={{
          ...eacFixture(),
          checked_at: null,
          current: false,
          logs: eacFixture().logs.map((e) => ({ ...e, checks: [] })),
        }}
        canVerify
        busy={busy()}
        error=""
        progress={busy() ? { done: 0, total: 1 } : undefined}
        onVerify={() => setBusy(true)}
        onCancel={() => setBusy(false)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("Contrôle d’extraction du CD"));
    await userEvent.click(c.getByRole("button", { name: "Vérifier les fichiers" }));
    expect(c.getByRole("progressbar")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Arrêter" }));
    expect(c.queryByRole("progressbar")).toBeNull();
  },
};
export const NoLog: Story = {
  args: { report: { reference: "release:example", logs: [], checked_at: null, current: false } },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).queryByText("Contrôle d’extraction du CD")).toBeNull();
  },
};

export const Stale: Story = {
  args: { report: { ...eacFixture(), current: false } },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("Contrôle d’extraction du CD"));
    expect(
      c.getByText("Résultats périmés : les fichiers ou les journaux ont changé."),
    ).toBeVisible();
  },
};
export const Unreadable: Story = {
  args: {
    report: {
      ...eacFixture(),
      current: false,
      checked_at: null,
      logs: eacFixture().logs.map((e) => ({
        ...e,
        error: "Unreadable original log",
        checks: [],
        log: { ...e.log, text: "", sessions: [] },
      })),
    },
    canVerify: false,
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("Contrôle d’extraction du CD"));
    expect(c.getByRole("alert")).toBeVisible();
    expect(c.getByRole("button", { name: "Vérifier les fichiers" })).toBeDisabled();
    expect(c.queryByText("Journal original")).toBeNull();
  },
};
