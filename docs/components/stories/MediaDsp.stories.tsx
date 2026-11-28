import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { MtvPlayerView } from "../../../src/components/MtvPlayerView";
import { mtvTestHost } from "../fixtures/mtv-player";
import type { MtvMediaControl } from "../../../src/mtv/media-control";
function Demo() {
  const [processed, setProcessed] = createSignal(false);
  const [media, setMedia] = createSignal<MtvMediaControl>({ volume: 0.4 });
  return (
    <>
      <button onClick={() => setProcessed(true)}>Activer le DSP natif</button>
      <button onClick={() => setMedia({ volume: 0.2 })}>Volume Phémios 20 %</button>
      <MtvPlayerView
        channel="first"
        active
        busy={false}
        media={media()}
        processedAudio={processed()}
        catalog={{
          videos: { first: ["M7lc1UVf-VE"] },
          yearVideos: {},
          years: [],
          channels: [{ value: "first", label: "Programme synthétique" }],
        }}
        playerHost={mtvTestHost()}
        onChannel={() => {}}
        onYear={() => {}}
        onStart={() => {}}
        onStop={() => {}}
      />
    </>
  );
}
const meta = { title: "Media/MediaDsp", component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NativeGain: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const volume = () =>
      canvasElement.querySelector<HTMLIFrameElement>("iframe")?.contentDocument?.body.dataset
        .volume;
    await waitFor(() => expect(volume()).toBe("0.4"));
    await userEvent.click(canvas.getByRole("button", { name: "Activer le DSP natif" }));
    await waitFor(() => expect(volume()).toBe("1"));
    await userEvent.click(canvas.getByRole("button", { name: "Volume Phémios 20 %" }));
    await waitFor(() => expect(volume()).toBe("1"));
    canvasElement.dataset.mediaDspChecked = "passed";
  },
};

/** Real browser decoder/worklet handoff, with synthetic PCM and a silent hardware output. */
function PortableDemo() {
  const [result, setResult] = createSignal("Prêt");
  const run = async () => {
    setResult("Préparation");
    const { createPcmGraph } = await import("../../../src/library/media-pcm");
    let generation = 0;
    const heard = new Set<number>();
    const graph = await createPcmGraph(
      (packet) => {
        if (packet.samples.some((value) => Math.abs(value) > 0.1)) heard.add(generation);
      },
      () => setResult("Erreur"),
    );
    const audio = new Audio();
    try {
      await graph.prime(new AbortController().signal);
      graph.setToken("a".repeat(32));
      audio.src = "/audio-fixture/tone.wav";
      audio.loop = true;
      const wait = async () => {
        const signal = AbortSignal.timeout(3000);
        while (!heard.has(generation)) {
          if (signal.aborted) throw signal.reason;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      };
      for (generation = 1; generation <= 2; generation++) {
        const detach = await graph.attach(audio);
        await audio.play();
        await wait();
        audio.pause();
        detach();
      }
      setResult("PCM et reprise validés");
    } catch (error) {
      setResult(
        `${String(error)} · WAV ${audio.canPlayType("audio/wav")} · ${audio.error?.message ?? ""}`,
      );
    } finally {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      await graph.close();
    }
  };
  return (
    <>
      <button onClick={() => void run()}>Tester le PCM portable</button>
      <output>{result()}</output>
    </>
  );
}
// Actual browser activation is required; automated userEvent is deliberately not a trusted gesture.
export const PortablePcm: Story = { render: () => <PortableDemo /> };
