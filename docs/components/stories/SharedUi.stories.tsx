import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { FileAudio, FolderOpen } from "lucide-solid";
import { Button } from "../../../packages/ui/Button";
import { DropHint } from "../../../packages/ui/DropHint";
import { IconButton } from "../../../packages/ui/IconButton";
import { PlayButton } from "../../../packages/ui/PlayButton";
import { StatusBadge } from "../../../packages/ui/StatusBadge";

/** These are the exact presentation sources consumed by both desktop applications. */
function Companions(props: {
  disabled: boolean;
  accent?: string;
  accentText?: string;
  hoverBackground?: string;
  hoverText?: string;
}) {
  const [playing, setPlaying] = createSignal(false);
  const [clicks, setClicks] = createSignal(0);
  return (
    <div
      style={{
        display: "grid",
        gap: "24px",
        "--accent": props.accent,
        "--accent-text": props.accentText,
        "--button-hover-background": props.hoverBackground,
        "--button-hover-color": props.hoverText,
      }}
    >
      <div style={{ display: "flex", gap: "12px", "align-items": "center" }}>
        <PlayButton
          state={playing() ? "pause" : "play"}
          label={playing() ? "Pause" : "Play"}
          disabled={props.disabled}
          onClick={() => {
            setPlaying(!playing());
            setClicks(clicks() + 1);
          }}
        />
        <Button tone="primary" disabled={props.disabled}>
          Add titles…
        </Button>
        <Button disabled={props.disabled}>Save…</Button>
        <Button busy>Saving</Button>
        <IconButton label="Open folder" icon={<FolderOpen size={18} />} disabled={props.disabled} />
      </div>
      <div style={{ display: "flex", gap: "8px", "flex-wrap": "wrap" }}>
        <StatusBadge tone="clean">Clean</StatusBadge>
        <StatusBadge tone="upscaled">Upscaled</StatusBadge>
        <StatusBadge tone="upsampled">Upsampled</StatusBadge>
        <StatusBadge tone="transcoded">Transcoded</StatusBadge>
        <StatusBadge tone="quality">Hi-Res</StatusBadge>
        <StatusBadge tone="muted">Unknown</StatusBadge>
      </div>
      <div
        style={{
          border: "1px dashed var(--border)",
          "border-radius": "var(--radius-lg)",
          width: "280px",
        }}
      >
        <DropHint icon={<FileAudio />} label="Drop audio files or folders to convert" />
      </div>
      <output aria-label="Playback clicks">{clicks()}</output>
    </div>
  );
}
const meta = {
  title: "Shared UI/Companions",
  component: Companions,
  args: {
    disabled: false,
  },
  argTypes: {
    accent: { control: "color" },
    accentText: { control: "color" },
    hoverBackground: { control: "color" },
    hoverText: { control: "color" },
  },
} satisfies Meta<typeof Companions>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FlacCompagnon: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const play = canvas.getByRole("button", { name: /^Play$/ });
    expect(play.getBoundingClientRect().width).toBe(38);
    expect(play.getBoundingClientRect().height).toBe(38);
    await userEvent.click(play);
    expect(canvas.getByRole("button", { name: /^Pause$/ })).toBeVisible();
    expect(canvas.getByLabelText("Playback clicks")).toHaveTextContent("1");
    expect(canvas.getByRole("button", { name: "Saving" })).toBeDisabled();
    const add = canvas.getByRole("button", { name: "Add titles…" });
    await userEvent.hover(add);
    expect(getComputedStyle(add).color).not.toBe(getComputedStyle(add).backgroundColor);
  },
};
export const Unavailable: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Play$/ }));
    expect(canvas.getByLabelText("Playback clicks")).toHaveTextContent("0");
  },
};

export const BlueHost: Story = {
  ...FlacCompagnon,
  args: { accent: "#4b82f0", accentText: "#fff", hoverBackground: "#171a24", hoverText: "#4b82f0" },
};
