import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { HqPlayerSettingsView } from "../../../src/components/HqPlayerSettingsView";
import { DisplayAwakeSettings } from "../../../src/components/DisplayAwakeSettings";
const meta = {
  title: "Settings/HqPlayer",
  component: HqPlayerSettingsView,
  args: {
    value: { host: "localhost", port: 4321, from: "", to: "" },
    busy: false,
    native: true,
    message: "",
    error: "",
    onField: () => {},
    onSave: () => {},
    onDisconnect: () => {},
    onClearError: () => {},
  },
  render: (args) => {
    const [value, setValue] = createSignal(args.value),
      [saved, setSaved] = createSignal("");
    return (
      <div class="settings-page">
        <DisplayAwakeSettings enabled error="" onChange={() => {}} />
        <HqPlayerSettingsView
          {...args}
          value={value()}
          onField={(key, next) =>
            setValue((old) => ({ ...old, [key]: key === "port" ? Number(next) : next }))
          }
          onSave={(test) => setSaved(test ? "test" : "save")}
        />
        <output aria-label="Action HQPlayer">{saved()}</output>
      </div>
    );
  },
} satisfies Meta<typeof HqPlayerSettingsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AlignedCards: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const first = canvasElement.querySelector(".settings-card")!.getBoundingClientRect();
    const hq = canvasElement.querySelector(".hqplayer-settings")!.getBoundingClientRect();
    expect(Math.abs(first.left - hq.left)).toBeLessThan(1);
    expect(Math.abs(first.right - hq.right)).toBeLessThan(1);
    await userEvent.clear(c.getByRole("textbox", { name: "Adresse HQPlayer" }));
    await userEvent.type(c.getByRole("textbox", { name: "Adresse HQPlayer" }), "music.example");
    expect(c.getByRole("textbox", { name: "Adresse HQPlayer" })).toHaveValue("music.example");
    await userEvent.click(c.getByRole("button", { name: "Enregistrer" }));
    expect(c.getByLabelText("Action HQPlayer")).toHaveTextContent("save");
    await userEvent.click(c.getByRole("button", { name: "Tester la connexion" }));
    expect(c.getByLabelText("Action HQPlayer")).toHaveTextContent("test");
    canvasElement.dataset.hqLayoutChecked = "passed";
  },
};
