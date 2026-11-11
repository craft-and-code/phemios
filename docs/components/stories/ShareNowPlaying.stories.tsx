import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { ShareNowPlayingView as ShareNowPlaying } from "../../../src/components/ShareNowPlayingView";
const meta = {
  title: "Media/ShareNowPlaying",
  component: ShareNowPlaying,
  args: {
    title: "Northern Lights",
    artist: "Example Artist",
    album: "Horizons",
    image:
      "data:image/svg+xml," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#132c24"/><circle cx="250" cy="220" r="150" fill="#a1c75d"/><text x="250" y="440" fill="white" text-anchor="middle" font-size="35">HORIZONS</text></svg>`,
      ),
  },
} satisfies Meta<typeof ShareNowPlaying>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Card: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Partager" }));
    const d = within(document.body).getByRole("alertdialog"),
      c = within(d);
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Télécharger l’image" })).not.toBeDisabled(),
    );
    const image = c.getByRole("img") as HTMLImageElement;
    await waitFor(() => expect(image.naturalWidth).toBe(1200));
    expect(image.naturalHeight).toBe(630);
    expect(image.getBoundingClientRect().right).toBeLessThanOrEqual(
      d.getBoundingClientRect().right,
    );
    expect(d.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.shareChecked = "passed";
  },
};

export const BrowserSharing: Story = {
  render: (args) => {
    const [opened, setOpened] = createSignal(""),
      [copied, setCopied] = createSignal(""),
      [downloaded, setDownloaded] = createSignal(0);
    return (
      <>
        <ShareNowPlaying
          {...args}
          onOpen={async (url) => {
            setOpened(url);
          }}
          onCopy={async (text) => {
            setCopied(text);
          }}
          onDownload={async (blob) => {
            setDownloaded(blob.size);
            return "Downloads/phemios-en-ecoute.png";
          }}
        />
        <output data-testid="opened">{opened()}</output>
        <output data-testid="copied">{copied()}</output>
        <output data-testid="downloaded">{downloaded()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const host = within(canvasElement);
    await userEvent.click(host.getByRole("button", { name: "Partager" }));
    const dialog = within(document.body).getByRole("alertdialog"),
      c = within(dialog);
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Télécharger l’image" })).not.toBeDisabled(),
    );
    await userEvent.click(c.getByRole("button", { name: "Télécharger l’image" }));
    await waitFor(() =>
      expect(Number(host.getByTestId("downloaded").textContent)).toBeGreaterThan(1000),
    );
    await userEvent.click(c.getByRole("button", { name: "Facebook" }));
    await waitFor(() =>
      expect(host.getByTestId("opened")).toHaveTextContent("https://www.facebook.com/"),
    );
    expect(host.getByTestId("copied")).toHaveTextContent(
      "Northern Lights · Example Artist · Horizons",
    );
    await userEvent.click(c.getByRole("button", { name: "X" }));
    await waitFor(() =>
      expect(host.getByTestId("opened")).toHaveTextContent("https://x.com/intent/tweet?text="),
    );
    expect(host.getByTestId("opened").textContent).not.toMatch(/localhost|127\.0\.0\.1/);
    await userEvent.click(c.getByRole("button", { name: "TikTok" }));
    await waitFor(() =>
      expect(host.getByTestId("opened")).toHaveTextContent("https://www.tiktok.com/"),
    );
    canvasElement.dataset.browserSharingChecked = "passed";
  },
};

export const Cloudinary: Story = {
  render: (args) => {
    const [uploads, setUploads] = createSignal(0),
      [opened, setOpened] = createSignal("");
    return (
      <>
        <ShareNowPlaying
          {...args}
          onCopy={async () => {}}
          onOpen={async (url) => {
            setOpened(url);
          }}
          onHost={async () => {
            setUploads(uploads() + 1);
            return "https://res.cloudinary.com/example-cloud/image/upload/v1/listening.png";
          }}
        />
        <output data-testid="uploads">{uploads()}</output>
        <output data-testid="hosted-open">{opened()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Partager" }));
    const d = within(document.body).getByRole("alertdialog"),
      dialog = within(d);
    await waitFor(() =>
      expect(
        dialog.getByRole("button", { name: "Héberger l’image avec Cloudinary" }),
      ).toBeEnabled(),
    );
    expect(c.getByTestId("uploads")).toHaveTextContent("0");
    await userEvent.click(dialog.getByRole("button", { name: "Héberger l’image avec Cloudinary" }));
    await waitFor(() =>
      expect(dialog.getByRole("button", { name: "Copier le lien de l’image" })).toBeVisible(),
    );
    expect(c.getByTestId("uploads")).toHaveTextContent("1");
    await userEvent.click(dialog.getByRole("button", { name: "X" }));
    await waitFor(() =>
      expect(c.getByTestId("hosted-open")).toHaveTextContent(
        encodeURIComponent(
          "https://res.cloudinary.com/example-cloud/image/upload/v1/listening.png",
        ),
      ),
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.cloudinaryChecked = "passed";
  },
};
