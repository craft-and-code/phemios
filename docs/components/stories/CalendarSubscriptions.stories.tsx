import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { HomeCalendarDialog } from "../../../src/components/HomeCalendarDialog";
import type { CalendarSource } from "../../../src/home/calendar";
const meta = {
  title: "Home/CalendarSubscriptions",
  component: HomeCalendarDialog,
  args: {
    sources: [],
    busy: false,
    canEdit: true,
    error: "",
    onClose: () => {},
    onAdd: async () => true,
    onRemove: async () => true,
  },
  render: (args) => {
    const [open, setOpen] = createSignal(true),
      [sources, setSources] = createSignal<CalendarSource[]>([...args.sources]);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open calendars</button>
        <Show when={open()}>
          <HomeCalendarDialog
            {...args}
            sources={sources()}
            onClose={() => setOpen(false)}
            onAdd={async (name, _url) => {
              setSources([...sources(), { id: 1, name }]);
              return true;
            }}
            onRemove={async (id) => {
              setSources(sources().filter((row) => row.id !== id));
              return true;
            }}
          />
        </Show>
      </>
    );
  },
} satisfies Meta<typeof HomeCalendarDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AddRemove: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(document.body);
    const dialog = canvas.getByRole("dialog");
    const controls = within(dialog);
    await userEvent.type(controls.getByLabelText("Nom du calendrier"), "Personal");
    await userEvent.type(
      controls.getByLabelText("Lien d’abonnement ICS"),
      "https://calendar.example/private.ics",
    );
    await userEvent.click(controls.getByRole("button", { name: "Ajouter le calendrier" }));
    expect(controls.getByText("Personal")).toBeVisible();
    expect(controls.getByLabelText("Lien d’abonnement ICS")).toHaveValue("");
    await userEvent.click(controls.getByRole("button", { name: "Retirer" }));
    expect(controls.queryByText("Personal")).toBeNull();
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(canvas.queryByRole("dialog")).toBeNull();
    canvasElement.dataset.calendarChecked = "passed";
  },
};
export const ReadOnly: Story = { args: { sources: [{ id: 1, name: "Personal" }], canEdit: false } };
