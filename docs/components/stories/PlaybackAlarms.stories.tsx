import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AlarmDialog } from "../../../src/components/home-dashboard/AlarmDialog";
import { AlarmList } from "../../../src/components/home-dashboard/AlarmList";
import type { PlaybackAlarm } from "../../../src/library/alarm-model";
import "../../../src/components/HomeDashboardView.css";
const selection = {
  key: "release:demo",
  reference: "release:demo",
  title: "Album de démonstration",
  detail: "",
  source: "server" as const,
};
const meta = {
  title: "Home/PlaybackAlarms",
  component: AlarmDialog,
  args: {
    onClose: () => {},
    onCreate: async (): Promise<boolean> => true,
    picker: (select) => (
      <button onClick={() => select(selection)}>Choisir Album de démonstration</button>
    ),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof AlarmDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Create: Story = {
  render: (args) => {
    const [open, setOpen] = createSignal(true),
      [created, setCreated] = createSignal(0);
    return (
      <>
        <Show when={open()}>
          <AlarmDialog
            {...args}
            osSupported
            onClose={() => setOpen(false)}
            onCreate={async (at, item, os) => {
              expect(Number.isFinite(at)).toBe(true);
              expect(item.title).toBe(selection.title);
              expect(os).toBe(true);
              setCreated((n) => n + 1);
              return true;
            }}
          />
        </Show>
        <output aria-label="Réveils créés">{created()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const body = within(document.body),
      dialog = within(await body.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Choisir Album de démonstration" }));
    expect(within(canvasElement).getByLabelText("Réveils créés")).toHaveTextContent("0");
    const field = dialog.getByLabelText("Date et heure") as HTMLInputElement;
    field.value = "2030-11-04T07:30";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await userEvent.click(dialog.getByRole("checkbox"));
    await userEvent.click(dialog.getByRole("button", { name: "Programmer le réveil" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    expect(within(canvasElement).getByLabelText("Réveils créés")).toHaveTextContent("1");
    canvasElement.dataset.alarmChecked = "passed";
  },
};
export const Manage: Story = {
  render: () => {
    const [items, setItems] = createSignal<PlaybackAlarm[]>([
        {
          id: "demo",
          at: Date.UTC(2030, 10, 4, 7, 30),
          selection,
          status: "scheduled",
          os: true,
          message: "",
        },
      ]),
      [running, setRunning] = createSignal(true);
    return (
      <AlarmList
        host={{
          alarms: {
            get items() {
              return items();
            },
            error: "",
            available: true,
            onRemove: async (id) => {
              setItems((rows) => rows.filter((row) => row.id !== id));
              return true;
            },
          },
          sleepTimer: {
            get phase() {
              return running() ? "running" : "idle";
            },
            remainingMs: 900000,
            error: "",
            onStart: () => true,
            onCancel: () => setRunning(false),
          },
          onAlarmCreate: () => {},
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("15:00", { exact: false })).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Annuler la minuterie" }));
    await userEvent.click(
      c.getByRole("button", { name: "Supprimer le réveil Album de démonstration" }),
    );
    expect(c.getByText("Aucun réveil ni minuteur actif.")).toBeVisible();
    canvasElement.dataset.alarmChecked = "passed";
  },
};

/** Static state for inspecting the management layout before fictional removal actions. */
export const Overview: Story = { render: Manage.render! };

export const UnavailableSystemLaunch: Story = {
  args: {
    osSupported: false,
    osReason:
      "Le lancement automatique nécessite la bibliothèque locale. Une session serveur demande une reconnexion après fermeture.",
  },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    expect(dialog.getByRole("checkbox")).toBeDisabled();
    expect(
      dialog.getByText(
        "Le lancement automatique nécessite la bibliothèque locale. Une session serveur demande une reconnexion après fermeture.",
      ),
    ).toBeVisible();
    canvasElement.dataset.alarmChecked = "passed";
  },
};

/** Emulate production, where the explorer-only helper class contributes no button layout. */
export const ProductionButtons: Story = {
  render: (args) => (
    <>
      <style>
        {
          ".home-alarm-dialog .component-controls {display:block!important;gap:0!important;margin:0!important;}"
        }
      </style>
      <AlarmDialog {...args} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    const submit = dialog
      .getByRole("button", { name: "Programmer le réveil" })
      .getBoundingClientRect();
    const cancel = dialog.getByRole("button", { name: "Annuler" }).getBoundingClientRect();
    expect(Math.max(cancel.left - submit.right, cancel.top - submit.bottom)).toBeGreaterThanOrEqual(
      8,
    );
    canvasElement.dataset.alarmChecked = "passed";
  },
};
export const DateAndMusicRequired: Story = {
  render: (args) => {
    const [open, setOpen] = createSignal(true),
      [calls, setCalls] = createSignal(0);
    return (
      <>
        <Show when={open()}>
          <AlarmDialog
            {...args}
            onClose={() => setOpen(false)}
            onCreate={async (at) => {
              expect(at).toBe(new Date("2030-11-04T07:30").getTime());
              setCalls((n) => n + 1);
              return true;
            }}
          />
        </Show>
        <output aria-label="Réveils créés">{calls()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const body = within(document.body),
      dialog = within(await body.findByRole("dialog"));
    const field = dialog.getByLabelText("Date et heure") as HTMLInputElement;
    field.value = "2030-11-04T07:30";
    field.dispatchEvent(new Event("change", { bubbles: true }));
    const submit = dialog.getByRole("button", { name: "Programmer le réveil" });
    expect(submit).not.toBeDisabled();
    await userEvent.click(submit);
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Choisissez la musique à lancer pour ce réveil.",
    );
    expect(within(canvasElement).getByLabelText("Réveils créés")).toHaveTextContent("0");
    await userEvent.click(dialog.getByRole("button", { name: "Choisir Album de démonstration" }));
    await userEvent.click(submit);
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    expect(within(canvasElement).getByLabelText("Réveils créés")).toHaveTextContent("1");
    canvasElement.dataset.alarmChecked = "passed";
  },
};
export const RefusedCreation: Story = {
  args: { onCreate: async () => false },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    const field = dialog.getByLabelText("Date et heure") as HTMLInputElement;
    field.value = "2030-11-04T07:30";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await userEvent.click(dialog.getByRole("button", { name: "Choisir Album de démonstration" }));
    await userEvent.click(dialog.getByRole("button", { name: "Programmer le réveil" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Le réveil n’a pas pu être enregistré. Réessayez.",
    );
    expect(dialog.getByRole("button", { name: "Programmer le réveil" })).not.toBeDisabled();
    canvasElement.dataset.alarmChecked = "passed";
  },
};
