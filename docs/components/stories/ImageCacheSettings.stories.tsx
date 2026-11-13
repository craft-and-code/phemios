import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ImageCacheSettings } from "../../../src/components/ImageCacheSettings";

const sampleUsage = { usedBytes: 768 * 1024 ** 2, limitMib: 1024, maxMib: 65536 };
const meta = {
  title: "Settings/ImageCache",
  component: ImageCacheSettings,
  args: { request: async () => sampleUsage },
} satisfies Meta<typeof ImageCacheSettings>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Available: Story = {
  render: () => {
    let usage = sampleUsage;
    return (
      <div id="settings-panel" class="settings-libraries">
        <ImageCacheSettings
          request={async (action) => {
            if (action.kind === "limit")
              usage = { ...usage, limitMib: action.mib, usedBytes: action.mib * 1024 ** 2 };
            if (action.kind === "clear") usage = { ...usage, usedBytes: 0 };
            return usage;
          }}
        />
      </div>
    );
  },
};

export const ChangeAndClear: Story = {
  ...Available,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole("spinbutton", { name: /Plafond sur cet appareil/ });
    const save = canvas.getByRole("button", { name: "Appliquer le plafond" });
    const clear = canvas.getByRole("button", { name: "Vider les images" });
    const card = canvas.getByRole("heading", { name: "Cache des images" }).parentElement!;
    const bounds = card.getBoundingClientRect();
    for (const control of [input, save, clear]) {
      const box = control.getBoundingClientRect();
      await expect(box.left).toBeGreaterThanOrEqual(bounds.left);
      await expect(box.right).toBeLessThanOrEqual(bounds.right);
    }
    await expect(save).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.click(save);
    await expect(input).toHaveFocus();
    await expect(input).toBeInvalid();
    await userEvent.type(input, "512");
    await userEvent.click(save);
    await waitFor(() => expect(input).toHaveValue(512));
    await expect(canvas.getByText("Espace occupé · 512 Mio")).toBeVisible();
    await userEvent.click(clear);
    await expect(canvas.getByText("Espace occupé · 0 o")).toBeVisible();
    await expect(input).toHaveValue(512);
    await expect(clear).toBeDisabled();
  },
};
