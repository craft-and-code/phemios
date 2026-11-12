import { expect, userEvent, within, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { StreamingPage } from "../../../src/views/StreamingPage";
import { t } from "../../../src/i18n";
const meta = { title: "Media/Streaming", component: StreamingPage } satisfies Meta<
  typeof StreamingPage
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Services: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(document.body);
    const logoAreas: number[] = [];
    for (const name of ["Qobuz", "TIDAL"]) {
      const image = c.getByRole("img", { name }) as HTMLImageElement;
      await waitFor(() => expect(image.complete && image.naturalWidth > 0).toBe(true));
      expect(new URL(image.src).origin).toBe(location.origin);
      expect(c.getByRole("heading", { name })).toBeVisible();
      const box = image.getBoundingClientRect(),
        card = image.closest(".settings-card")!.getBoundingClientRect();
      expect(box.width / box.height).toBeCloseTo(image.naturalWidth / image.naturalHeight, 1);
      logoAreas.push(box.width * box.height);
      const heading = c.getByRole("heading", { name }).getBoundingClientRect();
      expect(Math.abs(box.top + box.height / 2 - heading.top - heading.height / 2)).toBeLessThan(1);
      expect(box.width).toBeLessThanOrEqual(180);
      expect(box.left).toBeGreaterThanOrEqual(card.left);
      expect(box.right).toBeLessThanOrEqual(card.right);

      await userEvent.click(c.getByRole("button", { name: t("Connexion à {0}", name) }));
      const dialog = body.getByRole("dialog");
      expect(dialog).toHaveAccessibleName(t("Connexion à {0}", name));
      expect(within(dialog).getByRole("status")).toHaveTextContent(name);
      expect(dialog.querySelector("input")).toBeNull();
      const close = within(dialog).getByRole("button", { name: t("Fermer") });
      const bounds = close.getBoundingClientRect(),
        frame = dialog.getBoundingClientRect();
      expect(bounds.right).toBeLessThan(frame.right);
      expect(bounds.bottom).toBeLessThan(frame.bottom);
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      expect(body.queryByRole("dialog")).toBeNull();
    }
    expect(Math.max(...logoAreas) / Math.min(...logoAreas)).toBeLessThan(1.5);
    canvasElement.dataset.streamingChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Services,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
