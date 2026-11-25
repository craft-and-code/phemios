import { TelevisionDocument } from "../../../src/presentation/TelevisionDocument";
import { createSignal, onCleanup, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createPresentation, type PresentationKind } from "../../../src/presentation/controller";
import { PlaybackViewActions } from "../../../src/components/PlaybackViewActions";
import { ReceiverButton } from "../../../src/components/ReceiverDialog";
import { PresentationControlView } from "../../../src/components/PresentationControlView";
import { PresentationDialog } from "../../../src/components/PresentationDialog";
const television = {
  name: "Téléviseur du salon — Écran de démonstration",
  endpoint: "192.168.1.20:8009",
};
function Example(props: { mode: PresentationKind; refused?: boolean }) {
  const [opened, setOpened] = createSignal(true),
    [starts, setStarts] = createSignal(0),
    [connections, setConnections] = createSignal(0),
    [stops, setStops] = createSignal(0),
    [presented, setPresented] = createSignal(false);
  const share = createPresentation(
    {
      devices: async () => ({ items: [television] }),
      inspect: async () => "a".repeat(64),
      start: async (_airplay, _device, reply) => {
        setStarts(starts() + 1);
        reply(props.refused ? { error: "Capture refusée pour ce scénario." } : { ready: true });
        return 1;
      },
      connect: async () => {
        setConnections(connections() + 1);
      },
      status: async () => ({ status: "playing" }),
      stop: async () => {
        setStops(stops() + 1);
      },
    },
    () => "fictional-owner",
  );
  if (props.mode === "chromecast") void share.discover();
  return (
    <>
      <ReceiverButton
        receiver={props.mode === "chromecast" ? "Chromecast" : "AirPlay"}
        active={share.active()}
        onOpen={() => setOpened(true)}
      />
      <output aria-label="Share state">{share.status()}</output>
      <output aria-label="Native starts">{starts()}</output>
      <output aria-label="Receiver connections">{connections()}</output>
      <output aria-label="Native stops">{stops()}</output>
      <output aria-label="Playback presentation">{String(presented())}</output>
      <Show when={opened()}>
        <PresentationDialog
          mode={props.mode}
          share={share}
          onClose={() => setOpened(false)}
          onPresent={() => {
            setPresented(true);
          }}
        />
      </Show>
    </>
  );
}
const meta = {
  title: "Media/Presentation",
  component: Example,
  args: { mode: "chromecast" },
  parameters: {
    docs: {
      description: {
        component:
          "Real device selector and ownership controller with in-memory capture/receiver seams; no TV or screen is connected.",
      },
    },
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Chromecast: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    let modal = page.getByRole("dialog", { name: "Chromecast" }),
      dialog = within(modal);
    const tv = await dialog.findByRole("button", { name: television.name });
    expect(tv.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    expect(dialog.queryByText(/Dans le menu de Chrome|Dans Chrome sur cet ordinateur/)).toBeNull();
    await userEvent.click(tv);
    const trust = await dialog.findByRole("checkbox", {
      name: "Je reconnais ce téléviseur sur mon réseau de confiance.",
    });
    const start = dialog.getByRole("button", { name: "Partager la vue Lecture" });
    expect(start).toBeDisabled();
    await userEvent.click(trust);
    expect(start).toBeEnabled();
    await userEvent.click(start);
    expect(page.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(page.getByLabelText("Share state")).toHaveTextContent("playing"), {
      timeout: 3000,
    });
    expect(page.getByLabelText("Native starts")).toHaveTextContent("1");
    expect(page.getByLabelText("Playback presentation")).toHaveTextContent("true");
    await userEvent.click(page.getByRole("button", { name: "Chromecast" }));
    modal = page.getByRole("dialog", { name: "Chromecast" });
    dialog = within(modal);
    expect(dialog.getByText("La vue Lecture et son audio sont partagés.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Fermer" }));
    expect(page.getByLabelText("Native stops")).toHaveTextContent("0");
    await userEvent.click(page.getByRole("button", { name: "Chromecast" }));
    await userEvent.click(
      within(page.getByRole("dialog", { name: "Chromecast" })).getByRole("button", {
        name: "Arrêter le partage",
      }),
    );
    await waitFor(() => expect(page.getByLabelText("Native stops")).toHaveTextContent("1"));
    expect(page.getByLabelText("Share state")).toHaveTextContent("idle");
    canvasElement.dataset.presentationChecked = "passed";
  },
};
export const AirPlay: Story = {
  args: { mode: "airplay" },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body),
      dialog = within(page.getByRole("dialog", { name: "AirPlay" }));
    expect(dialog.queryByText(/Chrome|réglages Son|Moniteurs/)).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Partager la vue Lecture" }));
    await waitFor(() => expect(page.getByLabelText("Share state")).toHaveTextContent("playing"), {
      timeout: 3000,
    });
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    await userEvent.click(
      within(page.getByRole("dialog", { name: "AirPlay" })).getByRole("button", {
        name: "Choisir un autre téléviseur",
      }),
    );
    expect(page.getByLabelText("Native starts")).toHaveTextContent("1");
    expect(page.getByLabelText("Receiver connections")).toHaveTextContent("2");
    expect(page.getByRole("dialog").scrollWidth).toBeLessThanOrEqual(
      page.getByRole("dialog").clientWidth + 1,
    );
    canvasElement.dataset.airplayPresentationChecked = "passed";
  },
};
export const RefusedCapture: Story = {
  args: { mode: "airplay", refused: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", { name: "Partager la vue Lecture" }),
    );
    await waitFor(() => expect(page.getByLabelText("Share state")).toHaveTextContent("error"));
    expect(page.getByLabelText("Receiver connections")).toHaveTextContent("0");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    expect(within(page.getByRole("dialog")).getByRole("alert")).toHaveTextContent(
      "Capture refusée pour ce scénario.",
    );
    canvasElement.dataset.presentationRefusalChecked = "passed";
  },
};

const occupiedError =
  "Google Cast already has an application session; use --replace only to explicitly replace its playback. Une session de démonstration conserve un diagnostic complet, même après fermeture du sélecteur et pendant la lecture de cette explication.";
function PersistentExample(props: { synchronous?: boolean }) {
  const [discoveries, setDiscoveries] = createSignal(0),
    [copied, setCopied] = createSignal("");
  const share = createPresentation(
    {
      devices: async () => {
        setDiscoveries(discoveries() + 1);
        return { items: [television] };
      },
      inspect: async () => "a".repeat(64),
      start: async (_airplay, _device, reply) => {
        reply({ ready: true });
        return 1;
      },
      connect: async () => {
        throw Error(occupiedError);
      },
      status: async () => ({ status: "playing" }),
      stop: async () => {},
    },
    () => "fictional-owner",
  );
  return (
    <>
      <PresentationControlView
        mode="chromecast"
        share={share}
        onPresent={() => {
          if (props.synchronous) throw Error(occupiedError);
        }}
        onCopy={async (text) => {
          setCopied(text);
        }}
      />
      <PresentationControlView mode="chromecast" share={share} onPresent={() => {}} />
      <output aria-label="Discovery calls">{discoveries()}</output>
      <output aria-label="Copied diagnostic">{copied()}</output>
    </>
  );
}
export const PersistentFailure: Story = {
  render: () => <PersistentExample />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getAllByRole("button", { name: "Chromecast" })[0]!);
    let dialog = within(page.getByRole("dialog", { name: "Chromecast" }));
    await userEvent.click(await dialog.findByRole("button", { name: television.name }));
    await userEvent.click(
      await dialog.findByRole("checkbox", {
        name: "Je reconnais ce téléviseur sur mon réseau de confiance.",
      }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Partager la vue Lecture" }));
    await waitFor(() => expect(page.getAllByRole("dialog")).toHaveLength(1));
    dialog = within(page.getByRole("dialog", { name: "Chromecast" }));
    const error = dialog.getByRole("alert");
    expect(error).toHaveTextContent(occupiedError);
    await new Promise((resolve) => setTimeout(resolve, 16000));
    expect(error).toBeVisible();
    const modal = page.getByRole("dialog");
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    const selection = canvasElement.ownerDocument.getSelection()!;
    const range = canvasElement.ownerDocument.createRange();
    range.selectNodeContents(error);
    selection.removeAllRanges();
    selection.addRange(range);
    expect(selection.toString()).toContain(occupiedError);
    selection.removeAllRanges();
    await userEvent.click(dialog.getByRole("button", { name: "Copier le diagnostic" }));
    expect(page.getByLabelText("Copied diagnostic")).toHaveTextContent(occupiedError);
    await userEvent.click(dialog.getByRole("button", { name: "Fermer" }));
    expect(page.queryByRole("dialog")).toBeNull();
    await userEvent.click(page.getAllByRole("button", { name: "Chromecast" })[0]!);
    dialog = within(page.getByRole("dialog"));
    expect(dialog.getByRole("alert")).toHaveTextContent(occupiedError);
    expect(page.getByLabelText("Discovery calls")).toHaveTextContent("1");
    expect(
      dialog.getByRole("checkbox", {
        name: "Remplacer une lecture déjà présente sur ce téléviseur",
      }),
    ).not.toBeChecked();
    canvasElement.dataset.persistentPresentationChecked = "passed";
  },
};

export const SynchronousFailure: Story = {
  render: () => <PersistentExample synchronous />,
  play: async (context) => {
    await PersistentFailure.play!(context);
  },
};

function ReplacementExample() {
  const [replacement, setReplacement] = createSignal("not connected"),
    [starts, setStarts] = createSignal(0);
  let prepared = () => {};
  const share = createPresentation(
    {
      devices: async () => ({ items: [television] }),
      inspect: async () => "a".repeat(64),
      start: async (_airplay, _device, reply) => {
        prepared = () => reply({ ready: true });
        setStarts(starts() + 1);
        return 1;
      },
      connect: async (_id, _device, _pin, replace) => {
        setReplacement(String(replace));
      },
      status: async () => ({ status: "playing" }),
      stop: async () => {},
    },
    () => "fictional-owner",
  );
  return (
    <>
      <PresentationControlView mode="chromecast" share={share} onPresent={() => {}} />
      <button type="button" onClick={() => prepared()}>
        Complete fixture preparation
      </button>
      <output aria-label="Replacement sent to native">{replacement()}</output>
      <output aria-label="Preparation starts">{starts()}</output>
      <output aria-label="Replacement share state">{share.status()}</output>
    </>
  );
}
export const ReplacementSurvivesDialogClose: Story = {
  render: () => <ReplacementExample />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "Chromecast" }));
    const dialog = within(page.getByRole("dialog", { name: "Chromecast" }));
    await userEvent.click(await dialog.findByRole("button", { name: television.name }));
    await userEvent.click(
      await dialog.findByRole("checkbox", {
        name: "Je reconnais ce téléviseur sur mon réseau de confiance.",
      }),
    );
    const replace = dialog.getByRole("checkbox", {
      name: "Remplacer une lecture déjà présente sur ce téléviseur",
    });
    expect(replace).not.toBeChecked();
    await userEvent.click(replace);
    expect(replace).toBeChecked();
    await userEvent.click(dialog.getByRole("button", { name: "Partager la vue Lecture" }));
    expect(page.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(page.getByLabelText("Preparation starts")).toHaveTextContent("1"));
    expect(page.getByLabelText("Replacement share state")).toHaveTextContent("preparing");
    expect(page.getByLabelText("Replacement sent to native")).toHaveTextContent("not connected");
    await userEvent.click(page.getByRole("button", { name: "Complete fixture preparation" }));
    await waitFor(() =>
      expect(page.getByLabelText("Replacement sent to native")).toHaveTextContent("true"),
    );
    canvasElement.dataset.replacementForwarded = "passed";
  },
};

function ModesExample() {
  const [starts, setStarts] = createSignal(0),
    [presented, setPresented] = createSignal(0),
    [captured, setCaptured] = createSignal("");
  const share = createPresentation(
    {
      devices: async () => {
        throw Error("AirPlay must not discover Cast devices");
      },
      inspect: async () => "",
      start: async (_kind, _device, reply, content) => {
        setStarts(starts() + 1);
        setCaptured(content || "legacy");
        reply({ ready: true });
        return starts();
      },
      connect: async () => {},
      status: async () => ({ status: "playing" }),
      stop: async () => {},
    },
    () => "fictional-owner",
  );
  return (
    <>
      <PresentationControlView
        mode="airplay"
        share={share}
        onPresent={() => {
          setPresented(presented() + 1);
        }}
      />
      <output aria-label="Mode starts">{starts()}</output>
      <output aria-label="Mode presentation">{presented()}</output>
      <output aria-label="Captured mode">{captured()}</output>
    </>
  );
}
export const AirPlayModes: Story = {
  render: () => <ModesExample />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    let modal = page.getByRole("dialog", { name: "AirPlay" }),
      dialog = within(modal);
    expect(page.getByLabelText("Mode starts")).toHaveTextContent("0");
    expect(page.getByLabelText("Mode presentation")).toHaveTextContent("0");
    const sound = dialog.getByRole("radio", { name: "Son seul" });
    await userEvent.click(sound);
    expect(sound).toBeChecked();
    const labels = [...modal.querySelectorAll(".presentation-content label")];
    expect(labels).toHaveLength(2);
    for (const label of labels)
      expect(label.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    await userEvent.click(dialog.getByRole("button", { name: "Transmettre le son" }));
    await waitFor(() => expect(page.getByLabelText("Captured mode")).toHaveTextContent("audio"));
    expect(page.getByLabelText("Mode presentation")).toHaveTextContent("0");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    dialog = within(page.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Arrêter le partage" }));
    await waitFor(() => expect(dialog.getByRole("radio", { name: "Son seul" })).toBeVisible());
    const video = dialog.getByRole("radio", { name: "Son et image · vue Lecture" });
    video.focus();
    await userEvent.keyboard(" ");
    expect(video).toBeChecked();
    await userEvent.click(dialog.getByRole("button", { name: "Partager la vue Lecture" }));
    await waitFor(() => expect(page.getByLabelText("Captured mode")).toHaveTextContent("video"));
    expect(page.getByLabelText("Mode presentation")).toHaveTextContent("1");
    expect(page.getByLabelText("Mode starts")).toHaveTextContent("2");
    canvasElement.dataset.airplayModesChecked = "passed";
  },
};
export const TelevisionFrame: Story = {
  render: () => (
    <div class="app">
      <div class="topbar">Application header must stay outside the TV picture</div>
      <div class="sidebar">Application menu</div>
      <main>
        <section class="playback-page is-immersive is-television">
          <div class="playback-main" style={{ background: "#263a32" }}>
            <PlaybackViewActions
              expanded
              queue={false}
              onExpand={() => {}}
              onQueue={() => {}}
              receivers={
                <span class="presentation-control">
                  <ReceiverButton receiver="AirPlay" onOpen={() => {}} />
                </span>
              }
            />
            <div class="playback-stage">
              <p>Vue Lecture · 16:9</p>
            </div>
          </div>
        </section>
      </main>
      <div class="player-bar">Local footer</div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument,
      view = doc.defaultView!,
      frame = doc.querySelector(".playback-main")!.getBoundingClientRect();
    expect(Math.abs(frame.width / frame.height - 16 / 9)).toBeLessThan(0.001);
    expect(Math.abs(frame.x - (view.innerWidth - frame.width) / 2)).toBeLessThan(1);
    expect(Math.abs(frame.y - (view.innerHeight - frame.height) / 2)).toBeLessThan(1);
    for (const selector of [".topbar", ".sidebar", ".player-bar"])
      expect(view.getComputedStyle(doc.querySelector(selector)!).visibility).toBe("hidden");
    expect(frame.width).toBeLessThanOrEqual(view.innerWidth + 1);
    expect(frame.height).toBeLessThanOrEqual(view.innerHeight + 1);
    expect(within(canvasElement).getByRole("button", { name: "AirPlay" })).toBeVisible();
    canvasElement.dataset.televisionFrameChecked = "passed";
  },
};

function IndependentDocumentExample() {
  const [target, setTarget] = createSignal<Window>(),
    [ready, setReady] = createSignal(false),
    [page, setPage] = createSignal("Accueil");
  let style: HTMLStyleElement | undefined;
  const changeStyle = (inset: number) => {
    if (!style) {
      style = document.createElement("style");
      document.head.append(style);
    }
    style.textContent = `.tv-style-probe { padding-inline-start: ${inset}px; }`;
  };
  onCleanup(() => style?.remove());
  return (
    <>
      <p aria-label="Mac workspace">{page()}</p>
      <button onClick={() => setPage("Albums")}>Albums sur le Mac</button>
      <button onClick={() => setPage("Radios")}>Radios sur le Mac</button>
      <button onClick={() => changeStyle(33)}>Ajouter le style TV</button>
      <button onClick={() => changeStyle(65)}>Modifier le style TV</button>
      <button onClick={() => style?.remove()}>Retirer le style TV</button>
      <iframe
        title="TV Playback document"
        srcdoc="<!doctype html><html><head></head><body></body></html>"
        onLoad={(event) => setTarget(event.currentTarget.contentWindow!)}
        style={{ width: "100%", height: "360px", border: "0" }}
      />
      <Show when={target()} keyed>
        {(view) => (
          <TelevisionDocument target={view} onReady={() => setReady(true)}>
            <section class="playback-page is-immersive is-television">
              <div class="playback-main">
                <div class="playback-stage">
                  <h1>Lecture TV indépendante</h1>
                  <p class="tv-style-probe">La navigation du Mac ne remplace pas ce document.</p>
                </div>
              </div>
            </section>
          </TelevisionDocument>
        )}
      </Show>
      <output aria-label="TV document ready">{String(ready())}</output>
    </>
  );
}
export const IndependentDocument: Story = {
  render: () => <IndependentDocumentExample />,
  play: async ({ canvasElement }) => {
    const parent = within(canvasElement);
    await waitFor(() =>
      expect(parent.getByLabelText("TV document ready")).toHaveTextContent("true"),
    );
    const frame = canvasElement.querySelector("iframe")!,
      doc = frame.contentDocument!,
      tv = within(doc.body);
    const heading = tv.getByRole("heading", { name: "Lecture TV indépendante" });
    const bounds = doc.querySelector(".playback-main")!.getBoundingClientRect();
    expect(Math.abs(bounds.width / bounds.height - 16 / 9)).toBeLessThan(0.001);
    await userEvent.click(parent.getByRole("button", { name: "Albums sur le Mac" }));
    expect(parent.getByLabelText("Mac workspace")).toHaveTextContent("Albums");
    expect(tv.getByRole("heading", { name: "Lecture TV indépendante" })).toBe(heading);
    await userEvent.click(parent.getByRole("button", { name: "Radios sur le Mac" }));
    expect(parent.getByLabelText("Mac workspace")).toHaveTextContent("Radios");
    expect(tv.getByRole("heading", { name: "Lecture TV indépendante" })).toBe(heading);
    expect(doc.querySelector(".playback-main")!.getBoundingClientRect().width).toBe(bounds.width);
    const probe = doc.querySelector(".tv-style-probe")!;
    const inset = () => parseFloat(doc.defaultView!.getComputedStyle(probe).paddingInlineStart);
    expect(inset()).toBe(0);
    await userEvent.click(parent.getByRole("button", { name: "Ajouter le style TV" }));
    await waitFor(() => expect(inset()).toBe(33));
    await userEvent.click(parent.getByRole("button", { name: "Modifier le style TV" }));
    await waitFor(() => expect(inset()).toBe(65));
    await userEvent.click(parent.getByRole("button", { name: "Retirer le style TV" }));
    await waitFor(() => expect(inset()).toBe(0));
    expect(tv.getByRole("heading", { name: "Lecture TV indépendante" })).toBe(heading);
    canvasElement.dataset.independentTvChecked = "passed";
  },
};
