import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { ChoiceSelect } from "../../../src/components/ChoiceSelect";
import { createSignal, onMount, onCleanup } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { controlledValue } from "../fixtures/controlled";

const meta = {
  title: "Controls/ChoiceSelect",
  component: ChoiceSelect,
  args: {
    onChange: () => {},
    value: "local",
    label: "Fictional source",
    disabled: false,
    options: [
      { value: "local", label: "Bibliothèque locale" },
      { value: "server", label: "Serveur Aède" },
      { value: "unavailable", label: "Unavailable source", disabled: true },
    ],
  },
  argTypes: {
    value: { control: "select", options: ["local", "server", "unavailable"] },
    disabled: { control: "boolean" },
    onChange: { control: false },
  },
  render: (args) => {
    const [value, change] = controlledValue(() => args.value);
    return (
      <>
        <ChoiceSelect {...args} value={value()} onChange={change} />
        <output class="component-readout">Selected: {value()}</output>
      </>
    );
  },
  parameters: {
    docs: {
      description: {
        component:
          "The real themed choice popup with keyboard, accent-insensitive prefixes and outside dismissal. Selection changes only this in-memory fixture.",
      },
    },
  },
} satisfies Meta<typeof ChoiceSelect>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {};
export const Disabled: Story = { args: { disabled: true } };

export const NativeModal: Story = {
  render: (args) => {
    let dialog!: HTMLDialogElement;
    const [value, setValue] = createSignal(args.value);
    onMount(() => dialog.showModal());
    onCleanup(() => dialog.close());
    return (
      <dialog
        ref={(value) => {
          dialog = value;
        }}
        class="collection-dialog"
      >
        <h2>Choose a source</h2>
        <ChoiceSelect {...args} value={value()} onChange={setValue} />
        <output>{value()}</output>
      </dialog>
    );
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("combobox", { name: "Fictional source" }));
    const option = page.getByRole("option", { name: "Serveur Aède" });
    expect(option.closest("dialog")).not.toBeNull();
    const rect = option.getBoundingClientRect();
    expect(
      option.contains(
        document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
      ),
    ).toBe(true);
    await userEvent.click(option);
    await expect(page.getByRole("status")).toHaveTextContent("server");
  },
};

export const EscapeOwnership: Story = {
  render: (args) => {
    const [escapes, setEscapes] = createSignal(0);
    return (
      <div
        onKeyDown={(e) => {
          if (e.key === "Escape") setEscapes(escapes() + 1);
        }}
      >
        <ChoiceSelect {...args} />
        <output>Host escapes: {escapes()}</output>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      page = within(canvasElement.ownerDocument.body);
    await userEvent.click(c.getByRole("combobox"));
    await userEvent.keyboard("{Escape}");
    await expect(page.queryByRole("listbox")).toBeNull();
    await expect(c.getByRole("status")).toHaveTextContent("Host escapes: 0");
    await userEvent.keyboard("{Escape}");
    await expect(c.getByRole("status")).toHaveTextContent("Host escapes: 1");
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const ScrollDismissal: Story = {
  args: {
    value: "option0",
    options: Array.from({ length: 12 }, (_, index) => ({
      value: `option${index}`,
      label: `Option ${index}`,
    })),
  },
  render: (args) => (
    <div data-scroll-host style={{ height: "120px", overflow: "auto" }}>
      <div style={{ height: "400px", padding: "12px" }}>
        <ChoiceSelect {...args} />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      page = within(canvasElement.ownerDocument.body);
    await userEvent.click(c.getByRole("combobox"));
    await expect(page.getByRole("listbox")).toBeVisible();
    const popup = page.getByRole("listbox");
    window.dispatchEvent(new Event("scroll"));
    expect(popup).toBeVisible();
    popup.scrollTop = 50;
    popup.dispatchEvent(new Event("scroll"));
    await expect(popup).toBeVisible();
    const host = canvasElement.querySelector("[data-scroll-host]")!;
    host.scrollTop = 50;
    host.dispatchEvent(new Event("scroll"));
    await waitFor(() => expect(page.queryByRole("listbox")).toBeNull());
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const FocusNotifiesOnce: Story = {
  render: (args) => {
    const [calls, setCalls] = createSignal(0);
    return (
      <>
        <ChoiceSelect {...args} onFocus={() => setCalls(calls() + 1)} />
        <output aria-label="Focus notifications">{calls()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("combobox"));
    await expect(c.getByRole("status", { name: "Focus notifications" })).toHaveTextContent("1");
    await userEvent.keyboard("{Escape}");
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const FilterDoubleClickSelectsQuery: Story = {
  args: {
    filter: { label: "Filtrer les choix", empty: "Aucun choix" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Fictional source" }));
    const filter = page.getByRole<HTMLInputElement>("combobox", { name: "Filtrer les choix" });
    await userEvent.type(filter, "Bibliothèque locale");
    await userEvent.dblClick(filter);
    expect(filter.value.slice(filter.selectionStart!, filter.selectionEnd!)).toBe(
      "Bibliothèque locale",
    );
    await userEvent.keyboard("Serveur");
    expect(page.getByRole("option", { name: "Serveur Aède" })).toBeVisible();
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByRole("status")).toHaveTextContent("server");
    canvasElement.dataset.choiceFilterSelectionChecked = "passed";
  },
};
