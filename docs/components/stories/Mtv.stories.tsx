import { createMtvDisplay } from "../../../src/mtv/display";
import { TidalAlbumPlayer } from "../../../src/components/TidalAlbumPlayer";
import { createMtvSession } from "../../../src/mtv/session";
import { mtvTestHost } from "../fixtures/mtv-player";
import { WaveformSeekView } from "../../../src/components/WaveformSeekView";
import { idlePlayback } from "../../../src/library/playback-state";
import { PlayButton } from "../../../packages/ui/PlayButton";
import { batch, createEffect, on, createSignal, onMount, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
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

/** A same-origin related document exercises the real portal/relay without opening a browser popup. */
export const RetainedPlayback: Story = {
  render: (args) => {
    const [visible, setVisible] = createSignal(true),
      [audio, setAudio] = createSignal<"playing" | "paused">("playing"),
      [kind, setKind] = createSignal("Album"),
      [target, setTarget] = createSignal<Window>(),
      [detached, setDetached] = createSignal(false);
    const session = createMtvSession({
      identity: () => "fictional-owner",
      allowed: () => true,
      prepare: async () => {
        setAudio("paused");
      },
      playing: () => audio() === "playing",
    });
    const popup = {
      target: () => (detached() ? target() : undefined),
      busy: () => false,
      error: () => "",
      open: async () => {
        setDetached(true);
        return !!target();
      },
      close: async () => {
        setDetached(false);
      },
    };
    const display = createMtvDisplay({
      visible,
      allowed: () => true,
      session,
      popup,
      fail: console.error,
    });
    const navigate = () => setVisible(!visible());
    const playAudio = async (name: string) => {
      await session.pauseForHandoff();
      setKind(name);
      setAudio("playing");
    };
    onMount(() => void session.start());
    const host = mtvTestHost();
    return (
      <>
        <h1>{visible() ? "Sources musicales" : "Bibliothèque"}</h1>
        <button disabled={display.moving()} onClick={() => void navigate()}>
          Parcourir la bibliothèque
        </button>
        <div class="component-controls">
          {["Radio", "Podcast", "Streaming", "CD", "Vidéo", "Lecteur réseau"].map((name) => (
            <button onClick={() => void playAudio(name)}>Lire : {name}</button>
          ))}
        </div>
        <div style={{ height: "min(650px, calc(100dvh - 250px))" }} hidden={!visible()}>
          <MtvPlayerView
            {...args}
            visible={visible()}
            videoWindow={detached() ? target() : undefined}
            bookmark={session.bookmark()}
            onBookmark={session.captureBookmark}
            displayRevision={session.displayRevision()}
            active={session.active()}
            paused={session.paused()}
            busy={display.moving() || session.busy()}
            playerHost={host}
            error={session.error()}
            onPause={session.pause}
            onState={session.observe}
            onStart={() => void session.start()}
            onStop={session.stop}
          />
        </div>
        <iframe
          title="Fenêtre MTV indépendante"
          hidden={!detached()}
          srcdoc="<!doctype html><html><head></head><body></body></html>"
          onLoad={(event) => setTarget(event.currentTarget.contentWindow!)}
          style={{
            width: "100%",
            height: "min(650px, calc(100dvh - 250px))",
            border: "1px solid var(--border)",
          }}
        />
        <TidalAlbumPlayer
          id="4051023"
          audioActive={audio() === "playing"}
          suspended={session.busy() || (session.active() && !session.paused())}
          beforeOpen={() => session.pauseForHandoff()}
          onBack={() => {}}
        />
        <footer
          class="player-bar"
          style={{ position: "fixed", bottom: "0", left: "0", width: "100%" }}
        >
          <div class="now-playing">
            <strong>{kind()} de démonstration</strong>
            <small>{audio() === "playing" ? "Lecture" : "En pause"}</small>
          </div>
          <PlayButton
            class="play-button"
            state={audio() === "playing" ? "pause" : "play"}
            label={audio() === "playing" ? "Mettre l’audio en pause" : "Lancer la lecture audio"}
            onClick={() => (audio() === "playing" ? setAudio("paused") : void playAudio("Album"))}
          />
          <WaveformSeekView
            state={{ ...idlePlayback, status: audio(), reference: "track:fictional" }}
            path="M0 20 L100 4 L200 33 L300 10 L400 25 L500 3 L600 36 L700 9 L800 25 L900 5 L1000 20"
            complete
            duration={240000}
            position={75000}
            busy={false}
            loading={false}
            error=""
            title={undefined}
            onPreview={() => {}}
            onSeek={() => {}}
            onClearPreview={() => {}}
          />
        </footer>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const inline = () => canvasElement.querySelector<HTMLIFrameElement>(".mtv-frame");
    const state = (frame: HTMLIFrameElement | null | undefined) =>
      frame?.contentDocument?.querySelector("#state");
    const position = (frame: HTMLIFrameElement | null | undefined) =>
      Number(frame?.contentDocument?.querySelector("output")?.textContent);
    await waitFor(() => expect(state(inline())).toHaveTextContent("Lecture"));
    const header = canvasElement.querySelector(".mtv-header")!;
    expect(header.ownerDocument).toBe(canvasElement.ownerDocument);
    const initial = inline();
    await waitFor(() => expect(position(initial)).toBeGreaterThan(0.15));
    const beforeTransfer = position(initial);
    await userEvent.click(c.getByRole("button", { name: "Parcourir la bibliothèque" }));
    const doc = (c.getByTitle("Fenêtre MTV indépendante") as HTMLIFrameElement).contentDocument!;
    const external = () => doc.querySelector<HTMLIFrameElement>(".mtv-frame");
    await waitFor(() => expect(state(external())).toHaveTextContent("Lecture"));
    expect(inline()).toBeNull();
    expect(doc.querySelector(".mtv-header")).toBeNull();
    expect(canvasElement.querySelector(".mtv-header")).toBe(header);
    expect(header).not.toBeVisible();
    expect(
      Number(external()!.contentDocument!.body.dataset.initialPosition),
    ).toBeGreaterThanOrEqual(beforeTransfer);
    const externalBounds = external()!.getBoundingClientRect();
    expect(externalBounds.left).toBe(0);
    expect(externalBounds.width).toBe(doc.defaultView!.innerWidth);
    const pausedAt = position(external());
    await userEvent.click(c.getByRole("button", { name: "Lancer la lecture audio" }));
    await waitFor(() => expect(external()).toBeNull());
    await waitFor(() => expect(state(inline())).toHaveTextContent("Pause"));
    expect(position(inline())).toBeGreaterThanOrEqual(pausedAt);
    await userEvent.click(c.getByRole("button", { name: "Parcourir la bibliothèque" }));
    await waitFor(() => expect(header).toBeVisible());
    const pausedFrame = inline();
    await userEvent.click(c.getByRole("button", { name: "Parcourir la bibliothèque" }));
    expect(external()).toBeNull();
    expect(inline()).toBe(pausedFrame);
    await userEvent.click(c.getByRole("button", { name: "Parcourir la bibliothèque" }));
    expect(header).toBeVisible();
    expect(inline()).toBe(pausedFrame);
    const stableFrame = inline();
    for (const name of ["Radio", "Podcast", "Streaming", "CD", "Vidéo", "Lecteur réseau"]) {
      await userEvent.click(c.getByRole("button", { name: "Reprendre MTV" }));
      await waitFor(() => expect(state(inline())).toHaveTextContent("Lecture"));
      expect(getComputedStyle(canvasElement.querySelector(".waveform-played")!).stroke).toBe(
        getComputedStyle(canvasElement.querySelector(".waveform-envelope")!).stroke,
      );
      await userEvent.click(c.getByRole("button", { name: `Lire : ${name}` }));
      await waitFor(() => expect(c.getByText(`${name} de démonstration`)).toBeVisible());
      expect(state(inline())).toHaveTextContent("Pause");
      expect(inline()).toBe(stableFrame);
    }
    // Resume through the video surface, rather than through Phémios' header.
    const videoDoc = inline()!.contentDocument!;
    await userEvent
      .setup({ document: videoDoc })
      .click(within(videoDoc.body).getByRole("button", { name: "Lecture / Pause de la vidéo" }));
    await waitFor(() => expect(state(inline())).toHaveTextContent("Lecture"));
    expect(c.getByRole("button", { name: "Lancer la lecture audio" })).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Afficher le lecteur TIDAL" }));
    await waitFor(() => expect(c.getByTitle("Lecteur d’album TIDAL")).toBeVisible());
    expect(state(inline())).toHaveTextContent("Pause");
    await userEvent.click(c.getByRole("button", { name: "Reprendre MTV" }));
    await waitFor(() => expect(c.queryByTitle("Lecteur d’album TIDAL")).toBeNull());
    await userEvent.click(c.getByRole("combobox", { name: "Programme MTV" }));
    await waitFor(() => expect(within(document.body).getByRole("listbox")).toBeVisible());
    const menu = document.querySelector(".choice-options")!.getBoundingClientRect();
    expect(menu.right).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(c.getByRole("button", { name: "Mettre MTV en pause" }));
    canvasElement.dataset.mtvRetainedChecked = "passed";
  },
};

export const ProgrammeChanges: Story = {
  render: (args) => {
    const [year, setYear] = createSignal<number>(),
      [allowed, setAllowed] = createSignal(false);
    const session = createMtvSession({
      identity: () => "fictional-owner",
      allowed,
      prepare: async () => {},
      playing: () => false,
    });
    createEffect(
      on(allowed, (enabled) => {
        if (enabled) void session.visit();
      }),
    );
    onMount(() => setAllowed(true));
    return (
      <main style={{ height: "calc(100dvh - 60px)" }}>
        <MtvPlayerView
          {...args}
          catalog={{
            ...args.catalog!,
            yearVideos: { "1981": ["z5rRZdiu1UE"], "1994": ["dQw4w9WgXcQ"] },
          }}
          year={year()}
          active={session.active()}
          paused={session.paused()}
          busy={session.busy()}
          displayRevision={session.displayRevision()}
          onState={session.observe}
          onPause={session.pause}
          onStart={() => void session.start()}
          onStop={session.stop}
          onYear={(value) => void session.start(() => setYear(value))}
          playerHost={mtvTestHost()}
        />
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    let frame!: HTMLIFrameElement;
    await waitFor(() => {
      frame = canvasElement.querySelector(".mtv-frame")!;
      expect(frame?.contentDocument?.querySelector("#state")).toHaveTextContent("Lecture");
    });
    const data = () => frame.contentDocument!.body.dataset;
    expect(data().loads).toBe("1");
    expect(Number(data().plays ?? 0)).toBe(0);
    for (const year of ["1981", "1994"]) {
      if (year === "1994")
        await userEvent.click(c.getByRole("button", { name: "Mettre MTV en pause" }));
      const before = Number(data().loads);
      await userEvent.click(c.getByRole("combobox", { name: "Année MTV" }));
      await userEvent.click(within(document.body).getByRole("option", { name: year }));
      await waitFor(() =>
        expect(frame.contentDocument!.querySelector("#state")).toHaveTextContent("Lecture"),
      );
      expect(canvasElement.querySelector(".mtv-frame")).toBe(frame);
      expect(Number(data().loads)).toBe(before + 1);
      expect(Number(data().plays ?? 0)).toBe(0);
      expect(c.getByRole("button", { name: "Mettre MTV en pause" })).toBeEnabled();
    }
    await userEvent.click(c.getByRole("button", { name: "Mettre MTV en pause" }));
    expect(frame.contentDocument!.querySelector("#state")).toHaveTextContent("Pause");
    canvasElement.dataset.mtvProgrammeChecked = "passed";
  },
};
