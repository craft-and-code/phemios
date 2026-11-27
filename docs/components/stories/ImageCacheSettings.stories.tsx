import type { Meta, StoryObj } from "storybook-solidjs-vite";
import type { ImageCacheAction } from "../../../src/platform/desktop";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ImageCacheSettings } from "../../../src/components/ImageCacheSettings";

const sampleUsage = { usedBytes: 768 * 1024 ** 2, limitMib: 1024, maxMib: 65536 };
const meta = {
  title: "Settings/ImageCache",
  component: ImageCacheSettings,
  render: (args) => (
    <div id="settings-panel" class="settings-libraries">
      <ImageCacheSettings {...args} />
    </div>
  ),
  args: { request: async (_action: ImageCacheAction) => sampleUsage },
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

export const RefreshArtist: Story = {
  args: {
    artists: [{ reference: "artist:@phemios/local/orion", name: "Orion" }],
    request: async (action) => {
      if (action.kind === "refresh_artist") {
        expect(action.reference).toBe("artist:@phemios/local/orion");
        return { ...sampleUsage, usedBytes: 512 * 1024 ** 2 };
      }
      return sampleUsage;
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const refresh = await c.findByRole("button", { name: "Actualiser les visuels" });
    expect(refresh).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Artiste" }));
    await userEvent.click(within(document.body).getByRole("option", { name: "Orion" }));
    await userEvent.click(refresh);
    await waitFor(() => expect(c.getByText("Espace occupé · 512 Mio")).toBeVisible());
    expect(c.getByRole("button", { name: "Vider les images" })).toBeEnabled();
  },
};
