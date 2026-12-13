import { PlaybackClock } from "../../../src/components/PlaybackClock";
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
  identity: "salon._airplay._tcp.local",
};
const bedroomTelevision = { name: "Téléviseur de la chambre", endpoint: "192.168.1.21:8009" };
async function chooseCastTelevision(dialog: ReturnType<typeof within>, name = television.name) {
  const select = await dialog.findByRole("combobox", { name: "Téléviseurs disponibles" });
  await waitFor(() => expect(select).toBeEnabled());
  await userEvent.click(select);
  await userEvent.click(dialog.getByRole("option", { name }));
  return select;
}
function Example(props: { mode: PresentationKind; refused?: boolean; directAirplay?: boolean }) {
  let paired = false;
  const [opened, setOpened] = createSignal(true),
    [starts, setStarts] = createSignal(0),
    [connections, setConnections] = createSignal(0),
    [stops, setStops] = createSignal(0),
    [scans, setScans] = createSignal(0),
    [presented, setPresented] = createSignal(false);
  const share = createPresentation(
    {
      devices: async () => {
        setScans((value) => value + 1);
        return {
          items: props.mode === "chromecast" ? [television, bedroomTelevision] : [television],
        };
      },
      airplay: {
        prepare: async () => ({ ticket: "a".repeat(32), paired }),
        pair: async (_ticket, pin) => {
          if (pin !== "1234") throw Error("Code de démonstration incorrect.");
          paired = true;
          return { ticket: "a".repeat(32), paired: true };
        },
        cancel: async () => {},
        forget: async () => {},
      },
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
  if (props.mode === "chromecast" || props.directAirplay) void share.discover(props.mode);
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
      <output aria-label="Receiver scans">{scans()}</output>
      <output aria-label="Playback presentation">{String(presented())}</output>
      <Show when={opened()}>
        <PresentationDialog
          mode={props.mode}
          directAirplay={props.directAirplay}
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
    const tv = await chooseCastTelevision(dialog, bedroomTelevision.name);
    expect(tv).toHaveTextContent(bedroomTelevision.name);
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    expect(dialog.queryByText(/Dans le menu de Chrome|Dans Chrome sur cet ordinateur/)).toBeNull();
    const trustLabel = "Je reconnais ce téléviseur sur mon réseau de confiance.";
    await userEvent.click(await dialog.findByRole("checkbox", { name: trustLabel }));
    const replace = dialog.getByRole("checkbox", {
      name: "Remplacer une lecture déjà présente sur ce téléviseur",
    });
    await userEvent.click(replace);
    expect(replace).toBeChecked();
    await chooseCastTelevision(dialog);
    expect(replace).not.toBeChecked();
    expect(tv).toHaveTextContent(television.name);
    const trust = await dialog.findByRole("checkbox", { name: trustLabel });
    expect(trust).not.toBeChecked();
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
  const [discoveries, setDiscoveries] = createSignal(0);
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
      />
      <PresentationControlView mode="chromecast" share={share} onPresent={() => {}} />
      <output aria-label="Discovery calls">{discoveries()}</output>
    </>
  );
}
export const PersistentFailure: Story = {
  render: () => <PersistentExample />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getAllByRole("button", { name: "Chromecast" })[0]!);
    let dialog = within(page.getByRole("dialog", { name: "Chromecast" }));
    await chooseCastTelevision(dialog);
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
    expect(dialog.queryByRole("button", { name: "Copier le diagnostic" })).toBeNull();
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
    await chooseCastTelevision(dialog);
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
    [captured, setCaptured] = createSignal(""),
    [codec, setCodec] = createSignal("");
  const share = createPresentation(
    {
      devices: async () => {
        throw Error("AirPlay must not discover Cast devices");
      },
      inspect: async () => "",
      start: async (_kind, _device, reply, content, _view, airplayAac) => {
        setStarts(starts() + 1);
        setCaptured(content || "legacy");
        setCodec(airplayAac ? "AAC" : "ALAC");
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
      <output aria-label="Captured codec">{codec()}</output>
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
    expect(dialog.getByRole("combobox", { name: "Format audio" })).toHaveTextContent(
      "ALAC sans perte",
    );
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
    expect(page.getByLabelText("Captured codec")).toHaveTextContent("ALAC");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    dialog = within(page.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Arrêter le partage" }));
    await waitFor(() => expect(dialog.getByRole("radio", { name: "Son seul" })).toBeVisible());
    const video = dialog.getByRole("radio", { name: "Son et image · vue Lecture" });
    video.focus();
    await userEvent.keyboard(" ");
    expect(video).toBeChecked();
    await userEvent.click(dialog.getByRole("combobox", { name: "Format audio" }));
    await userEvent.click(dialog.getByRole("option", { name: "AAC compatible TV (avec perte)" }));
    await userEvent.click(dialog.getByRole("button", { name: "Partager la vue Lecture" }));
    await waitFor(() => expect(page.getByLabelText("Captured mode")).toHaveTextContent("video"));
    expect(page.getByLabelText("Mode presentation")).toHaveTextContent("1");
    expect(page.getByLabelText("Mode starts")).toHaveTextContent("2");
    expect(page.getByLabelText("Captured codec")).toHaveTextContent("AAC");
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
            <PlaybackViewActions expanded queue={false} onExpand={() => {}} onQueue={() => {}} />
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
    expect(
      within(canvasElement).queryByRole("button", { name: "AirPlay" }),
    ).not.toBeInTheDocument();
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

export const InAppAirPlay: Story = {
  args: { mode: "airplay", directAirplay: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const modal = page.getByRole("dialog", { name: "AirPlay" });
    const dialog = within(modal);
    expect(dialog.queryByText(/sélecteur AirPlay d’Apple/)).toBeNull();
    const header = modal.querySelector("header")!.getBoundingClientRect();
    const intro = dialog
      .getByText("Transmettez le son seul ou la vue Lecture avec son audio sur votre téléviseur.")
      .getBoundingClientRect();
    expect(intro.top - header.bottom).toBeGreaterThanOrEqual(6);
    expect(intro.top - header.bottom).toBeLessThanOrEqual(10);
    const choices = [...modal.querySelectorAll(".presentation-content label")].map((node) =>
      node.getBoundingClientRect(),
    );
    expect(choices[1]!.top - choices[0]!.bottom).toBeLessThanOrEqual(4);
    const fieldset = modal.querySelector("fieldset")!.getBoundingClientRect();
    expect(fieldset.top - intro.bottom).toBeGreaterThanOrEqual(10);
    const start = dialog.getByRole("button", { name: "Partager la vue Lecture" });
    expect(start).toBeDisabled();
    const receiver = await dialog.findByRole("combobox", { name: "Récepteur AirPlay" });
    await waitFor(() => expect(receiver).toBeEnabled());
    await userEvent.click(receiver);
    await userEvent.click(page.getByRole("option", { name: television.name }));
    const receiverHeading = modal
      .querySelector(".presentation-airplay .section-heading")!
      .getBoundingClientRect();
    expect(receiver.getBoundingClientRect().top - receiverHeading.bottom).toBeLessThanOrEqual(10);
    const note = modal.querySelector("small")!.getBoundingClientRect();
    expect(start.getBoundingClientRect().top - note.bottom).toBeGreaterThanOrEqual(10);
    const code = await dialog.findByLabelText("Code affiché sur le téléviseur");
    expect(start).toBeDisabled();
    await userEvent.type(code, "1234");
    await userEvent.click(dialog.getByRole("button", { name: "Associer" }));
    await waitFor(() => expect(dialog.getByText("Récepteur associé")).toBeVisible());
    expect(start).toBeEnabled();
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    expect(page.getByLabelText("Native starts")).toHaveTextContent("0");
    // Explicit mode and pairing remain independent: selecting audio only does not start capture.
    await userEvent.click(dialog.getByRole("radio", { name: "Son seul" }));
    await userEvent.click(dialog.getByRole("button", { name: "Transmettre le son" }));
    await waitFor(() => expect(page.getByLabelText("Share state")).toHaveTextContent("playing"), {
      timeout: 3000,
    });
    expect(page.getByLabelText("Playback presentation")).toHaveTextContent("false");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    expect(within(page.getByRole("dialog")).getByText("Le son seul est partagé.")).toBeVisible();
    const actions = [
      ...page.getByRole("dialog").querySelectorAll(".presentation-actions button"),
    ].map((node) => node.getBoundingClientRect());
    expect(actions).toHaveLength(2);
    const gap =
      Math.abs(actions[0]!.top - actions[1]!.top) < 1
        ? actions[1]!.left - actions[0]!.right
        : actions[1]!.top - actions[0]!.bottom;
    expect(gap).toBeGreaterThanOrEqual(8);
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", { name: "Arrêter le partage" }),
    );
    const stopped = within(page.getByRole("dialog"));
    await waitFor(() =>
      expect(stopped.getByRole("button", { name: "Transmettre le son" })).toBeEnabled(),
    );
    expect(stopped.getByText("Récepteur associé")).toBeVisible();
    expect(stopped.queryByLabelText("Code affiché sur le téléviseur")).toBeNull();
    expect(page.getByLabelText("Native starts")).toHaveTextContent("1");
    expect(page.getByLabelText("Native stops")).toHaveTextContent("1");
    await userEvent.click(stopped.getByRole("button", { name: "Transmettre le son" }));
    await waitFor(() => expect(page.getByLabelText("Share state")).toHaveTextContent("playing"), {
      timeout: 3000,
    });
    expect(page.getByLabelText("Native starts")).toHaveTextContent("2");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    const again = within(page.getByRole("dialog"));
    await userEvent.click(again.getByRole("button", { name: "Arrêter le partage" }));
    await waitFor(() =>
      expect(again.getByRole("button", { name: "Transmettre le son" })).toBeEnabled(),
    );
    await userEvent.click(again.getByRole("radio", { name: "Son et image · vue Lecture" }));
    await userEvent.click(again.getByRole("button", { name: "Partager la vue Lecture" }));
    await waitFor(() => expect(page.getByLabelText("Share state")).toHaveTextContent("playing"), {
      timeout: 3000,
    });
    expect(page.getByLabelText("Native starts")).toHaveTextContent("3");
    expect(page.getByLabelText("Native stops")).toHaveTextContent("2");
    expect(page.getByLabelText("Receiver scans")).toHaveTextContent("1");
    expect(page.getByLabelText("Playback presentation")).toHaveTextContent("true");
    canvasElement.dataset.inAppAirplayChecked = "passed";
  },
};
export const InAppAirPlayNarrow: Story = {
  ...InAppAirPlay,
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

function PendingRetirementExample(props: { pendingStart?: boolean; pendingReadiness?: boolean }) {
  const [starts, setStarts] = createSignal(0),
    [stops, setStops] = createSignal(0),
    [connections, setConnections] = createSignal(0),
    [settled, setSettled] = createSignal(0);
  let release: ReturnType<typeof setTimeout> | undefined;
  const share = createPresentation(
    {
      devices: async () => ({ items: [] }),
      inspect: async () => "",
      start: async (_airplay, _device, reply) => {
        setStarts(starts() + 1);
        if (props.pendingStart)
          await new Promise<void>((resolve) => {
            release = setTimeout(resolve, 3000);
          });
        if (!props.pendingReadiness || starts() > 1) reply({ ready: true });
        return starts();
      },
      connect: async () => {
        setConnections(connections() + 1);
        if (!props.pendingStart && starts() === 1)
          throw Error("Le récepteur de démonstration a interrompu son démarrage.");
      },
      stop: async () => {
        setStops(stops() + 1);
        if (!props.pendingStart && !props.pendingReadiness)
          await new Promise<void>((resolve) => {
            release = setTimeout(resolve, 3000);
          });
      },
      status: async () => ({ status: "playing" }),
    },
    () => "fictional-owner",
  );
  const observed = {
    ...share,
    begin: (...args: Parameters<typeof share.begin>) =>
      share.begin(...args).finally(() => setSettled((value) => value + 1)),
  };
  onCleanup(() => clearTimeout(release));
  return (
    <>
      <PresentationControlView mode="airplay" share={observed} onPresent={() => {}} />
      <output aria-label="Retirement starts">{starts()}</output>
      <output aria-label="Retirement stops">{stops()}</output>
      <output aria-label="Retirement connections">{connections()}</output>
      <output aria-label="Completed start requests">{settled()}</output>
    </>
  );
}
export const PendingRetirement: Story = {
  render: () => <PendingRetirementExample />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", { name: "Partager la vue Lecture" }),
    );
    const error = await page.findByRole("alert");
    expect(error).toHaveTextContent("Le récepteur de démonstration");
    const dialog = within(page.getByRole("dialog"));
    expect(dialog.getByText("Arrêt du partage…")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Arrêter le partage" })).toBeDisabled();
    expect(dialog.queryByRole("button", { name: "Partager la vue Lecture" })).toBeNull();
    expect(page.getByLabelText("Retirement starts")).toHaveTextContent("1");
    expect(page.getByLabelText("Retirement stops")).toHaveTextContent("1");
    await waitFor(
      () => expect(dialog.getByRole("button", { name: "Partager la vue Lecture" })).toBeEnabled(),
      { timeout: 5000 },
    );
    expect(error).toHaveTextContent("Le récepteur de démonstration");
    canvasElement.dataset.retirementChecked = "passed";
  },
};

function DiscoveryFailureExample() {
  const [ready, setReady] = createSignal(false);
  let airplayReads = 0;
  const share = createPresentation(
    {
      devices: async (mode) => {
        if (mode === "airplay" && ++airplayReads === 1)
          throw Error("La découverte AirPlay a échoué pour ce scénario.");
        return {
          items:
            mode === "airplay"
              ? [television]
              : [{ name: "Chromecast de démonstration", endpoint: "192.168.1.30:8009" }],
        };
      },
      airplay: {
        prepare: async () => ({ ticket: "a".repeat(32), paired: true }),
        pair: async () => ({ ticket: "a".repeat(32), paired: true }),
        cancel: async () => {},
        forget: async () => {},
      },
      inspect: async () => "a".repeat(64),
      start: async () => {
        throw Error("Capture unused in this scenario");
      },
      connect: async () => {},
      status: async () => ({ status: "playing" }),
      stop: async () => {},
    },
    () => "fictional-owner",
  );
  void share.discover().then(() => setReady(true));
  return (
    <Show when={ready()}>
      <PresentationControlView mode="airplay" directAirplay share={share} onPresent={() => {}} />
    </Show>
  );
}
export const ProtocolDiscoveryFailure: Story = {
  render: () => <DiscoveryFailureExample />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole("button", { name: "AirPlay" }));
    const modal = page.getByRole("dialog", { name: "AirPlay" });
    const dialog = within(modal);
    await waitFor(() =>
      expect(dialog.getByRole("alert")).toHaveTextContent(
        "La découverte AirPlay a échoué pour ce scénario.",
      ),
    );
    expect(dialog.getByRole("combobox", { name: "Récepteur AirPlay" })).toBeDisabled();
    expect(dialog.queryByText("Chromecast de démonstration")).toBeNull();
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    canvasElement.dataset.protocolDiscoveryChecked = "passed";
  },
};

export const PendingStartCancellation: Story = {
  render: () => <PendingRetirementExample pendingStart />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", {
        name: "Partager la vue Lecture",
      }),
    );
    await waitFor(() => expect(page.getByLabelText("Retirement starts")).toHaveTextContent("1"));
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    const dialog = within(page.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Arrêter le partage" }));
    expect(dialog.getByText("Arrêt du partage…")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Arrêter le partage" })).toBeDisabled();
    expect(dialog.queryByRole("button", { name: "Partager la vue Lecture" })).toBeNull();
    expect(page.getByLabelText("Retirement stops")).toHaveTextContent("0");
    await waitFor(
      () =>
        expect(
          dialog.getByRole("button", {
            name: "Partager la vue Lecture",
          }),
        ).toBeEnabled(),
      { timeout: 5000 },
    );
    expect(page.getByLabelText("Retirement stops")).toHaveTextContent("1");
    expect(page.getByLabelText("Retirement connections")).toHaveTextContent("0");
    canvasElement.dataset.startCancellationChecked = "passed";
  },
};

export const PendingReadinessCancellation: Story = {
  render: () => <PendingRetirementExample pendingReadiness />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", { name: "Partager la vue Lecture" }),
    );
    await waitFor(() => expect(page.getByLabelText("Retirement starts")).toHaveTextContent("1"));
    expect(page.getByLabelText("Completed start requests")).toHaveTextContent("0");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", { name: "Arrêter le partage" }),
    );
    await waitFor(() =>
      expect(page.getByLabelText("Completed start requests")).toHaveTextContent("1"),
    );
    expect(page.getByLabelText("Retirement stops")).toHaveTextContent("1");
    expect(page.getByLabelText("Retirement connections")).toHaveTextContent("0");
    await userEvent.click(
      within(page.getByRole("dialog")).getByRole("button", { name: "Partager la vue Lecture" }),
    );
    await waitFor(() =>
      expect(page.getByLabelText("Completed start requests")).toHaveTextContent("2"),
    );
    expect(page.getByLabelText("Retirement connections")).toHaveTextContent("1");
    expect(page.queryByRole("alert")).toBeNull();
    canvasElement.dataset.readinessCancellationChecked = "passed";
  },
};

export const TrackClock: Story = {
  render: () => {
    const [clock, setClock] = createSignal({ position: 90000, duration: 180000 });
    return (
      <>
        <button onClick={() => setClock({ position: 0, duration: 600000 })}>
          Next clock track
        </button>
        <div style={{ position: "relative", height: "100px" }}>
          <PlaybackClock {...clock()} />
        </div>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByLabelText("Position de lecture")).toHaveTextContent("1:30 / 3:00");
    await userEvent.click(c.getByRole("button", { name: "Next clock track" }));
    expect(c.getByLabelText("Position de lecture")).toHaveTextContent("0:00 / 10:00");
    canvasElement.dataset.trackClockChecked = "passed";
  },
};
