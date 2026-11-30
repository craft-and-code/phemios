import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { ApiKeyField } from "../../../src/components/ApiKeyField";
const meta = {
  title: "Settings/ApiKeyField",
  component: ApiKeyField,
  args: {
    label: "Example provider",
    value: "",
    configured: false,
    disabled: false,
    busy: false,
    removable: false,
    onInput: () => {},
    onSave: () => {},
  },
  render: () => {
    const [key, setKey] = createSignal(""),
      [configured, setConfigured] = createSignal(false);
    return (
      <div class="settings-page">
        <div class="settings-card">
          <ApiKeyField
            label="Example provider"
            value={key()}
            configured={configured()}
            disabled={false}
            busy={false}
            removable={configured()}
            onInput={setKey}
            onSave={(remove) => {
              setConfigured(!remove);
              setKey("");
            }}
          />
        </div>
      </div>
    );
  },
} satisfies Meta<typeof ApiKeyField>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Lifecycle: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      save = c.getByRole("button", { name: "Enregistrer" }),
      remove = c.getByRole("button", { name: "Supprimer la clé" });
    expect(save).toBeDisabled();
    expect(remove).toBeDisabled();
    const label = c.getByText("Example provider · absente", { selector: "label" });
    expect(getComputedStyle(label).cursor).toBe("pointer");
    await userEvent.click(label);
    expect(c.getByLabelText("Example provider · absente")).toHaveFocus();
    await userEvent.type(c.getByLabelText("Example provider · absente"), "example-only");
    expect(save).toBeEnabled();
    expect(remove).toBeDisabled();
    await userEvent.click(save);
    expect(c.getByLabelText("Example provider · configurée")).toBeDisabled();
    expect(save).toBeDisabled();
    expect(remove).toBeEnabled();
    await userEvent.click(remove);
    expect(c.getByLabelText("Example provider · absente")).toBeEnabled();
    expect(save).toBeDisabled();
    expect(remove).toBeDisabled();
    canvasElement.dataset.apiKeyLifecycle = "passed";
  },
};
