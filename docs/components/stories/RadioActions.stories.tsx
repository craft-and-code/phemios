import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { RadioStationGallery } from "../../../src/components/RadioStationGallery";
import { CopyTextButton } from "../../../src/components/CopyTextButton";
import { stationLogoBytes } from "../fixtures/station-logo";
const meta = { title: "Media/RadioActions" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const station = {
  uuid: "12345678-1234-1234-1234-123456789012",
  name: "Radio Horizons",
  country: "France",
  countryCode: "FR",
  tags: "jazz",
  codec: "FLAC",
  bitrate: 800,
};
export const CoverCorners: Story = {
  render: () => {
    const [favourite, setFavourite] = createSignal(false),
      [later, setLater] = createSignal(false),
      [plays, setPlays] = createSignal(0),
      [adds, setAdds] = createSignal(0);
    return (
      <>
        <RadioStationGallery
          stations={[station]}
          loadLogo={() => stationLogoBytes()}
          onPlay={() => {
            setPlays(plays() + 1);
          }}
          onAppend={async () => {
            setAdds(adds() + 1);
            return 1;
          }}
          writable
          favourite={() => favourite()}
          onFavourite={() => {
            setFavourite(!favourite());
          }}
          laterWritable
          later={() => later()}
          onLater={async () => {
            setLater(!later());
          }}
        />
        <button>Hors de la pochette</button>
        <output aria-label="Lectures">{plays()}</output>
        <output aria-label="Ajouts">{adds()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      cover = canvasElement.querySelector<HTMLElement>(".radio-cover")!;
    const inspect = c.getByRole("button", { name: "Voir la radio Radio Horizons" });
    inspect.focus();
    const add = c.getByRole("button", { name: "Ajouter Radio Horizons à la suite" }),
      play = c.getByRole("button", { name: "Lire Radio Horizons" });
    const heart = c.getByRole("button", { name: "Ajouter Radio Horizons aux favoris" }),
      later = c.getByRole("button", { name: "Ajouter Radio Horizons à À écouter plus tard" });
    const a = add.getBoundingClientRect(),
      p = play.getBoundingClientRect(),
      h = heart.getBoundingClientRect(),
      l = later.getBoundingClientRect(),
      bounds = cover.getBoundingClientRect();
    expect(a.left).toBeLessThan(p.left);
    expect(Math.abs(a.top - p.top)).toBeLessThan(1);
    expect(h.top).toBeGreaterThan(a.bottom);
    expect(Math.abs(h.left - a.left)).toBeLessThan(1);
    expect(Math.abs(l.left - p.left)).toBeLessThan(1);
    expect(Math.abs(l.top - h.top)).toBeLessThan(1);
    for (const control of [a, p, h, l]) {
      expect(control.left).toBeGreaterThanOrEqual(bounds.left);
      expect(control.right).toBeLessThanOrEqual(bounds.right);
      expect(control.width).toBe(control.height);
    }
    await userEvent.click(add);
    expect(c.getByLabelText("Ajouts")).toHaveTextContent("1");
    expect(c.getByLabelText("Lectures")).toHaveTextContent("0");
    await userEvent.click(heart);
    await userEvent.click(later);
    await userEvent.click(c.getByRole("button", { name: "Hors de la pochette" }));
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(later).toHaveAttribute("aria-pressed", "true");
    expect(getComputedStyle(heart).opacity).toBe("1");
    expect(getComputedStyle(later).opacity).toBe("1");
    inspect.focus();
    await userEvent.click(play);
    expect(c.getByLabelText("Lectures")).toHaveTextContent("1");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.radioCornersChecked = "passed";
  },
};
export const ClipboardRetry: Story = {
  render: () => {
    let attempts = 0;
    const [text, setText] = createSignal("Nacre — Une éclaircie"),
      [copied, setCopied] = createSignal("");
    return (
      <>
        <CopyTextButton
          text={text()}
          label="Copier l’artiste et le titre"
          onCopy={async (value) => {
            if (++attempts === 1) throw Error("Denied");
            setCopied(value);
          }}
        />
        <output aria-label="Copie">{copied()}</output>
        <button onClick={() => setText("Nacre — L’aube")}>Titre suivant</button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      copy = c.getByRole("button", { name: "Copier l’artiste et le titre" });
    copy.focus();
    await userEvent.keyboard("{Enter}");
    expect(canvasElement.querySelector(".copy-text-feedback")!).toHaveTextContent(
      "La copie a échoué.",
    );
    expect(copy).toHaveFocus();
    expect(copy).toBeEnabled();
    await userEvent.keyboard("{Enter}");
    expect(canvasElement.querySelector(".copy-text-feedback")!).toHaveTextContent("Copié");
    expect(c.getByLabelText("Copie")).toHaveTextContent("Nacre — Une éclaircie");
    expect(copy).toHaveFocus();
    await userEvent.click(c.getByRole("button", { name: "Titre suivant" }));
    expect(canvasElement.querySelector(".copy-text-feedback")!.textContent).toBe("");
    await userEvent.click(copy);
    expect(c.getByLabelText("Copie")).toHaveTextContent("Nacre — L’aube");
    canvasElement.dataset.radioCopyChecked = "passed";
  },
};
