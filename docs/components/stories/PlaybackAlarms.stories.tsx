import { HolidaySettings } from "../../../src/components/HolidaySettings";
import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { QueueAddView } from "../../../src/components/QueueAddView";
import { AlarmQueuePicker } from "../../../src/components/AlarmQueuePicker";
import { AlarmDialog } from "../../../src/components/home-dashboard/AlarmDialog";
import { AlarmScheduleStatus } from "../../../src/components/home-dashboard/AlarmScheduleStatus";
import { AlarmList } from "../../../src/components/home-dashboard/AlarmList";
import { alarmDateInput, type PlaybackAlarm } from "../../../src/library/alarm-model";
import { nextWeeklyAlarm } from "../../../src/library/alarm-calendar";
import "../../../src/components/HomeDashboardView.css";
const selection = {
  key: "release:demo",
  reference: "release:demo",
  title: "Album de démonstration",
  detail: "",
  source: "server" as const,
};
const futureAlarmDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 2);
  date.setHours(7, 30, 0, 0);
  return alarmDateInput(date.getTime());
};
function setField(field: HTMLElement, value: string) {
  (field as HTMLInputElement).value = value;
  field.dispatchEvent(new Event("change", { bubbles: true }));
}
function setDateTime(dialog: ReturnType<typeof within>, value = futureAlarmDate()) {
  const [date, time] = value.split("T") as [string, string];
  setField(dialog.getByLabelText("Date"), date);
  setField(dialog.getByLabelText("Heure"), time);
}
const meta = {
  title: "Home/PlaybackAlarms",
  component: AlarmDialog,
  args: {
    onClose: () => {},
    onSave: async (): Promise<boolean> => true,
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
            onSave={async (at, item, os) => {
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
    setDateTime(dialog);
    await userEvent.click(dialog.getByRole("checkbox", { name: /Lancer Phémios/ }));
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
      [running, setRunning] = createSignal(true),
      [error, setError] = createSignal("");
    let refused = false;
    return (
      <AlarmList
        host={{
          alarms: {
            get items() {
              return items();
            },
            get error() {
              return error();
            },
            available: true,
            onRemove: async (id) => {
              if (!refused) {
                refused = true;
                setError("Suppression indisponible. Réessayez.");
                return false;
              }
              setError("");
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
    const trash = c.getByRole("button", { name: "Supprimer le réveil Album de démonstration" });
    await userEvent.click(trash);
    expect(trash).toHaveAttribute("aria-expanded", "true");
    const cancel = c.getByRole("button", { name: "Annuler" });
    expect(cancel).toHaveAccessibleDescription("Supprimer le réveil « Album de démonstration » ?");
    expect(cancel).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(trash).toHaveFocus();
    expect(trash).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Enter}");
    const confirm = c.getByRole("button", { name: "Supprimer" });
    await userEvent.click(confirm);
    expect(c.getByRole("alert")).toHaveTextContent("Suppression indisponible. Réessayez.");
    expect(c.getByText("Album de démonstration")).toBeVisible();
    await userEvent.click(confirm);
    expect(c.getByText("Aucun réveil ni minuteur actif.")).toBeVisible();
    expect(c.getByRole("button", { name: "Ajouter un réveil" })).toHaveFocus();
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
    expect(dialog.getByRole("checkbox", { name: /Lancer Phémios/ })).toBeDisabled();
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
export const TimeAndMusicRequired: Story = {
  args: { osSupported: true },
  render: (args) => {
    const [open, setOpen] = createSignal(true),
      [calls, setCalls] = createSignal(0);
    return (
      <>
        <Show when={open()}>
          <AlarmDialog
            {...args}
            onClose={() => setOpen(false)}
            onSave={async (at) => {
              expect(at).toBe(new Date(futureAlarmDate()).getTime());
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
    const field = dialog.getByLabelText("Date");
    const time = dialog.getByLabelText("Heure");
    const bounds = (await body.findByRole("dialog")).getBoundingClientRect();
    const dateBox = field.getBoundingClientRect(),
      timeBox = time.getBoundingClientRect();
    expect(dateBox.left).toBeGreaterThan(bounds.left);
    expect(timeBox.right).toBeLessThan(bounds.right);
    expect(Math.max(timeBox.left - dateBox.right, timeBox.top - dateBox.bottom)).toBeGreaterThan(0);
    const submit = dialog.getByRole("button", { name: "Programmer le réveil" });
    expect(submit).not.toBeDisabled();
    expect(field).toHaveAttribute("aria-invalid", "false");
    const neutral = getComputedStyle(time).borderTopColor;
    await userEvent.click(submit);
    expect(time).toHaveFocus();
    expect(field).toHaveAttribute("aria-invalid", "false");
    expect(time).toHaveAttribute("aria-invalid", "true");
    expect(time).toHaveAccessibleDescription("Choisissez une heure.");
    await waitFor(() => expect(getComputedStyle(time).borderTopColor).not.toBe(neutral));
    const systemLaunch = dialog.getByRole("checkbox", { name: /Lancer Phémios/ });
    await userEvent.click(systemLaunch);
    setDateTime(dialog, alarmDateInput(Date.now() + 363 * 86400000));
    await userEvent.click(submit);
    expect(field).toHaveAccessibleDescription(
      "Choisissez une date entre une minute et 360 jours pour le lancement système.",
    );
    await userEvent.click(systemLaunch);
    expect(field).toHaveAttribute("aria-invalid", "false");
    setDateTime(dialog);
    expect(field).toHaveAttribute("aria-invalid", "false");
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
export const TodayWithoutDate: Story = {
  render: (args) => {
    const [scheduled, setScheduled] = createSignal<number>();
    return (
      <>
        <AlarmDialog
          {...args}
          onSave={async (at) => {
            setScheduled(at);
            return true;
          }}
        />
        <output aria-label="Date enregistrée">
          {scheduled() === undefined ? "" : alarmDateInput(scheduled()!)}
        </output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    const field = dialog.getByLabelText("Date");
    const time = dialog.getByLabelText("Heure");
    const submit = dialog.getByRole("button", { name: "Programmer le réveil" });
    const saved = within(canvasElement).getByLabelText("Date enregistrée");
    const submitAtNine = () => {
      const realNow = Date.now;
      Date.now = () => new Date(2026, 10, 13, 9, 0).getTime();
      try {
        submit.click();
      } finally {
        Date.now = realNow;
      }
    };
    expect(field).toHaveValue("");
    expect(field).not.toBeRequired();
    expect(field).toHaveAccessibleDescription("Date du jour si le champ est vide.");
    await userEvent.click(dialog.getByRole("button", { name: "Choisir Album de démonstration" }));
    setField(time, "08:00");
    submitAtNine();
    expect(time).toHaveFocus();
    expect(time).toHaveAccessibleDescription("Choisissez une heure à venir ou une autre date.");
    expect(field).toHaveAttribute("aria-invalid", "false");
    expect(saved).toBeEmptyDOMElement();
    setField(time, "10:30");
    submitAtNine();
    expect(saved).toHaveTextContent("2026-11-13T10:30");
    canvasElement.dataset.alarmChecked = "passed";
  },
};
export const RefusedCreation: Story = {
  args: { onSave: async () => false },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    setDateTime(dialog);
    await userEvent.click(dialog.getByRole("button", { name: "Choisir Album de démonstration" }));
    await userEvent.click(dialog.getByRole("button", { name: "Programmer le réveil" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Le réveil n’a pas pu être enregistré. Réessayez.",
    );
    expect(dialog.getByRole("button", { name: "Programmer le réveil" })).not.toBeDisabled();
    canvasElement.dataset.alarmChecked = "passed";
  },
};

export const WeeklyRadio: Story = {
  render: (args) => {
    const [open, setOpen] = createSignal(true);
    return (
      <Show when={open()}>
        <AlarmDialog
          {...args}
          osSupported
          onClose={() => setOpen(false)}
          picker={(select) => (
            <button
              type="button"
              onClick={() =>
                select({
                  key: "station",
                  title: "Radio Exemple",
                  source: "server",
                  detail: "",
                  radio: {
                    uuid: "5eb9d6fa-c2c6-43a8-81ee-dde5b2788824",
                    name: "Radio Exemple",
                    country: "France",
                    tags: "",
                    codec: "MP3",
                    bitrate: 128,
                  },
                })
              }
            >
              Choisir Radio Exemple
            </button>
          )}
          onSave={async (at, item, os, options) => {
            expect(at).toBeUndefined();
            expect(item.radio?.name).toBe("Radio Exemple");
            expect(os).toBe(false);
            expect(options).toEqual({
              name: "Matin",
              repeat: { weekdays: [1, 5], time: "07:30", skipHolidays: true },
            });
            return true;
          }}
        />
      </Show>
    );
  },
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: /Nom du réveil/ }), "Matin");
    const monday = dialog.getByRole("checkbox", { name: "lundi" });
    const date = dialog.getByLabelText("Date");
    const hour = dialog.getByLabelText("Heure");
    setDateTime(dialog);
    await userEvent.click(monday);
    expect(date).not.toBeVisible();
    expect(date).toBeDisabled();
    expect(hour).toHaveValue("07:30");
    await userEvent.click(monday);
    expect(date).toBeVisible();
    expect(date).toHaveValue(futureAlarmDate().slice(0, 10));
    await userEvent.click(monday);
    await userEvent.click(dialog.getByRole("checkbox", { name: "vendredi" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: /Ignorer les jours fériés/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Choisir Radio Exemple" }));
    const bounds = (await body.findByRole("dialog")).getBoundingClientRect();
    const submit = dialog.getByRole("button", { name: "Programmer le réveil" });
    const button = submit.getBoundingClientRect();
    await expect(button.left).toBeGreaterThanOrEqual(bounds.left);
    await expect(button.right).toBeLessThanOrEqual(bounds.right);
    await userEvent.click(submit);
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    canvasElement.dataset.alarmChecked = "passed";
  },
};

export const HolidayCountry: Story = {
  render: () => (
    <div id="settings-panel">
      <HolidaySettings />
    </div>
  ),
};

export const Edit: Story = {
  render: (args) => {
    const repeat = { weekdays: [1], time: "07:30", skipHolidays: true, country: "FR" };
    const [items, setItems] = createSignal<PlaybackAlarm[]>([
      {
        id: "morning",
        at: nextWeeklyAlarm(repeat, Date.now()),
        selection,
        status: "scheduled",
        message: "",
        name: "Matin",
        repeat,
      },
    ]);
    const [editing, setEditing] = createSignal<PlaybackAlarm>();
    return (
      <>
        <AlarmScheduleStatus
          host={{
            identity: "fixture",
            alarms: {
              get items() {
                return items();
              },
              error: "",
              available: true,
              onRemove: async () => false,
            },
            onAlarmEdit: setEditing,
          }}
        />
        <Show when={editing()} keyed>
          {(previous) => (
            <AlarmDialog
              {...args}
              editing={previous}
              onClose={() => setEditing(undefined)}
              onSave={async (at, selection, os, settings) => {
                expect(at).toBeUndefined();
                expect(os).toBe(false);
                expect(settings?.repeat).toEqual({
                  weekdays: [1],
                  time: "08:15",
                  skipHolidays: true,
                });
                const updated = { ...repeat, ...settings?.repeat };
                setItems([
                  {
                    ...previous,
                    at: nextWeeklyAlarm(updated, Date.now()),
                    repeat: updated,
                    selection,
                    name: settings?.name ?? "",
                  },
                ]);
                return true;
              }}
            />
          )}
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      body = within(document.body);
    const status = canvas.getByRole("button", { name: "Gérer les réveils" });
    await userEvent.click(status);
    const panel = await body.findByRole("dialog", { name: "Réveils et minuteurs" });
    const manager = within(panel);
    const edit = manager.getByRole("button", { name: "Modifier le réveil Matin" });
    const remove = manager.getByRole("button", { name: "Supprimer le réveil Matin" });
    const pencil = edit.getBoundingClientRect(),
      trash = remove.getBoundingClientRect();
    const gap = Number.parseFloat(getComputedStyle(panel).getPropertyValue("--control-gap"));
    expect(trash.left - pencil.right).toBeCloseTo(gap, 0);
    expect(pencil.top + pencil.height / 2).toBeCloseTo(trash.top + trash.height / 2, 0);
    await userEvent.click(edit);
    const dialog = within(await body.findByRole("dialog", { name: "Modifier le réveil" }));
    expect(dialog.getByLabelText("Date")).not.toBeVisible();
    const time = dialog.getByLabelText("Heure");
    expect(time).toHaveValue("07:30");
    expect(dialog.getByRole("checkbox", { name: "lundi" })).toBeChecked();
    expect(dialog.getByRole("checkbox", { name: /Ignorer les jours fériés/ })).toBeChecked();
    expect(dialog.getByText(selection.title)).toBeVisible();
    const name = dialog.getByRole("textbox", { name: /Nom du réveil/ });
    expect(name).toHaveValue("Matin");
    await userEvent.clear(name);
    await userEvent.type(name, "Réveil du lundi");
    setField(time, "08:15");
    await userEvent.click(dialog.getByRole("button", { name: "Enregistrer les modifications" }));
    await waitFor(() =>
      expect(body.queryByRole("dialog", { name: "Modifier le réveil" })).toBeNull(),
    );
    expect(
      manager.getByRole("button", { name: "Modifier le réveil Réveil du lundi" }),
    ).toHaveFocus();
    expect(status).toHaveTextContent("1 réveil");
    expect(status.querySelector("time")).toHaveTextContent("08:15");
    await userEvent.tab();
    panel.focus();
    const close = manager.getByRole("button", { name: "Fermer" });
    expect(close).toHaveFocus();
    expect(close.matches(":focus-visible")).toBe(true);
    expect(getComputedStyle(panel).outlineStyle).toBe("none");
    canvasElement.dataset.alarmChecked = "passed";
  },
};

export const QueueSnapshot: Story = {
  render: (args) => {
    const [created, setCreated] = createSignal("");
    const rows = ["B", "A", "B"].map((title) => ({
      reference: `track:${title}`,
      title,
      album: null,
      artist: "Fictional",
      number: 1,
      albumTotal: 1,
    }));
    return (
      <>
        <AlarmDialog
          {...args}
          picker={(select) => (
            <AlarmQueuePicker queue={rows} source="server" disabled={false} onSelect={select} />
          )}
          onSave={async (_at, item) => {
            setCreated(item.alarmQueue?.join(", ") ?? "");
            return true;
          }}
        />
        <output aria-label="Liste enregistrée">{created()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(document.body).findByRole("dialog"));
    expect(
      dialog.getAllByRole("listitem").map((item) => item.querySelector("strong")?.textContent),
    ).toEqual(["B", "A", "B"]);
    await userEvent.click(dialog.getByRole("button", { name: "Utiliser la liste de lecture" }));
    setDateTime(dialog);
    await userEvent.click(dialog.getByRole("button", { name: "Programmer le réveil" }));
    await waitFor(() =>
      expect(within(canvasElement).getByLabelText("Liste enregistrée")).toHaveTextContent(
        "track:B, track:A, track:B",
      ),
    );
    canvasElement.dataset.alarmQueueChecked = "passed";
  },
};

export const CategoryScrollClearance: Story = {
  render: (args) => {
    const [queue, setQueue] = createSignal(false);
    return (
      <AlarmDialog
        {...args}
        picker={() => (
          <div style={{ width: "min(245px, 100%)" }}>
            <QueueAddView
              category="all"
              query=""
              rows={[]}
              loading={false}
              pending=""
              added=""
              error=""
              more={false}
              offset={0}
              origins={false}
              image={() => undefined}
              disabled={() => ""}
              onQuery={() => {}}
              onCategory={() => setQueue(false)}
              onAdd={() => {}}
              onOffset={() => {}}
              onRefresh={() => {}}
              onCancel={() => {}}
              onRadios={() => {}}
              extraCategory={{
                label: "Liste de lecture",
                selected: queue(),
                onSelect: () => setQueue(true),
                content: <p>File du réveil</p>,
              }}
            />
          </div>
        )}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const dialog = await within(document.body).findByRole("dialog");
    const strip = dialog.querySelector<HTMLElement>(".queue-add-categories")!;
    const indicator = strip.querySelector<HTMLElement>(".queue-category-indicator")!;
    const contentBottom = () => strip.getBoundingClientRect().top + strip.clientHeight;
    expect(strip.scrollWidth).toBeGreaterThan(strip.clientWidth);
    expect(contentBottom() - indicator.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(7);
    const radio = within(strip).getByRole("button", { name: "Liste de lecture" });
    await userEvent.click(radio);
    await waitFor(() => expect(radio).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => {
      expect(strip.scrollLeft).toBeGreaterThan(0);
      const viewport = strip.getBoundingClientRect();
      const selected = radio.getBoundingClientRect();
      const line = indicator.getBoundingClientRect();
      expect(selected.right).toBeLessThanOrEqual(viewport.right + 1);
      expect(Math.abs(selected.bottom - line.bottom)).toBeLessThan(1);
      expect(contentBottom() - selected.bottom).toBeGreaterThanOrEqual(7);
    });
    canvasElement.dataset.queueScrollbarChecked = "passed";
  },
};
