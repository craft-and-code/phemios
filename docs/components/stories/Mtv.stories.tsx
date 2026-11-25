import { batch, createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { MtvPlayerView } from "../../../src/components/MtvPlayerView";
import { createJSXDecorator } from "storybook-solidjs-vite";
import globalCss from "../../../src/styles.css?inline";
const meta = {
  title: "Media/MTV",
  component: MtvPlayerView,
  decorators: [
    createJSXDecorator((Story) => (
      <>
        <style>{globalCss}</style>
        <Story />
      </>
    )),
  ],
  args: {
    onChannel: () => {},
    onYear: () => {},
    onStart: () => {},
    onStop: () => {},
    channel: "1stday",
    active: false,
    busy: false,
    catalog: {
      videos: { "1stday": ["M7lc1UVf-VE"], unplugged: ["M7lc1UVf-VE"] },
      yearVideos: { "1981": ["M7lc1UVf-VE"], "1994": ["M7lc1UVf-VE"], "2025": ["M7lc1UVf-VE"] },
      years: [1981, 1994, 2025],
      channels: [
        { value: "1stday", label: "MTV — premier jour" },
        { value: "unplugged", label: "Unplugged + Live Sessions" },
      ],
    },
  },
  render: (args) => {
    const [year, setYear] = createSignal<number>(),
      [channel, setChannel] = createSignal(args.channel),
      [active, setActive] = createSignal(false),
      [visible, setVisible] = createSignal(true);
    return (
      <>
        <Show when={visible()}>
          <MtvPlayerView
            {...args}
            year={year()}
            channel={channel()}
            active={active()}
            onStart={() => setActive(true)}
            onStop={() => setActive(false)}
            onYear={setYear}
            onChannel={(value) => {
              batch(() => {
                setYear(undefined);
                setChannel(value);
              });
            }}
          />
        </Show>
        <button onClick={() => setVisible(false)}>Quitter MTV</button>
      </>
    );
  },
} satisfies Meta<typeof MtvPlayerView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Controls: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const controls = [...canvasElement.querySelectorAll<HTMLElement>(".mtv-selectors button")];
    if (window.innerWidth >= 900) {
      for (const control of controls)
        expect(
          Math.abs(control.getBoundingClientRect().top - controls[0]!.getBoundingClientRect().top),
        ).toBeLessThan(1);
    }
    for (const control of controls)
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);

    expect(canvasElement.querySelector(".mtv-attribution")).toBeNull();
    expect(canvasElement.querySelector("iframe")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Regarder" }));
    expect(canvasElement.querySelector("iframe")?.src).toContain("www.youtube-nocookie.com/embed/");
    const policy = canvasElement.querySelector("iframe")!.allow;
    expect(policy).toContain("presentation");
    expect(policy).toContain("remote-playback");
    expect(canvasElement.querySelector("iframe")!.sandbox.contains("allow-presentation")).toBe(
      true,
    );
    await userEvent.click(c.getByRole("button", { name: "Arrêter" }));
    expect(canvasElement.querySelector("iframe")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Regarder" }));
    await userEvent.click(c.getByRole("button", { name: "Quitter MTV" }));
    expect(canvasElement.querySelector("iframe")).toBeNull();
    canvasElement.dataset.mtvChecked = "passed";
  },
};
export const Player: Story = {};

export const RemainingHeight: Story = {
  render: (args) => (
    <main style={{ height: "calc(100dvh - 80px)" }}>
      <MtvPlayerView {...args} active />
    </main>
  ),
  play: async ({ canvasElement }) => {
    const main = canvasElement.querySelector("main")!,
      page = main.querySelector(".mtv-page")!,
      frame = page.querySelector("iframe")!;
    expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight + 1);
    const above =
        frame.getBoundingClientRect().top -
        page.querySelector(".mtv-header")!.getBoundingClientRect().bottom,
      below = main.getBoundingClientRect().bottom - frame.getBoundingClientRect().bottom;
    expect(above).toBeGreaterThanOrEqual(16);
    expect(Math.abs(above - below)).toBeLessThan(1);
    expect(page.querySelector(".mtv-attribution")).toBeNull();
    canvasElement.dataset.mtvHeightChecked = "passed";
  },
};
