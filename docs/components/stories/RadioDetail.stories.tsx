import { parseStations } from "../../../src/radio/directory";
import { RadioStreams } from "../../../src/components/RadioStreams";
import { PlaybackRadio } from "../../../src/components/PlaybackRadio";
import { HistoryNowPlaying } from "../../../src/components/HistoryNowPlaying";
import { HistoryExternalRow } from "../../../src/components/HistoryExternalRow";
import { RadioEditorial } from "../../../src/components/RadioEditorial";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createSignal } from "solid-js";
import { RadioStationDetail } from "../../../src/components/RadioStationDetail";
import { RadioStationNotes } from "../../../src/components/RadioStationNotes";
import { t } from "../../../src/i18n";
import { stationLogoBytes } from "../fixtures/station-logo";
const meta = { title: "Media/RadioDetail", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Station: Story = {
  render: () => {
    const [plays, setPlays] = createSignal(0),
      [added, setAdded] = createSignal(0),
      [later, setLater] = createSignal(false);
    return (
      <section class="page radio-page">
        <RadioStationDetail
          station={{
            uuid: "fictional",
            name: "Example Radio",
            country: "France",
            countryCode: "FR",
            tags: "rock, metal",
            website: "https://radio.example.org/programmes",
            codec: "FLAC",
            bitrate: 1411,
          }}
          track={{
            title: "Morning Song",
            artist: "Example Artist",
            album: "First Album",
            durationSeconds: 210,
            source: "azuracast",
          }}
          loadLogo={() => stationLogoBytes()}
          favourite={false}
          later={later()}
          laterWritable
          onLater={async () => {
            setLater(!later());
          }}
          writable={true}
          onFavourite={() => {}}
          onBack={() => {}}
          onPlay={() => setPlays(plays() + 1)}
          onAppend={async () => {
            setAdded(added() + 1);
            return 1;
          }}
        />
        <output data-testid="plays">{plays()}</output>
        <output data-testid="added">{added()}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector(".station-logo img")).not.toBeNull());
    const facts = canvasElement.querySelector(".radio-detail-facts, .detail-facts")!;
    const attribution = canvasElement.querySelector(".radio-station-detail > .muted")!;
    expect(getComputedStyle(facts).color).toBe(getComputedStyle(attribution).color);
    expect(canvasElement.querySelector(".radio-detail-hero .settings-actions")).toBeNull();
    const cover = canvasElement.querySelector<HTMLElement>(".radio-detail-logo")!;
    const play = within(cover).getByRole("button", { name: "Lire Example Radio" });
    play.focus();
    const add = within(cover).getByRole("button", { name: "Ajouter Example Radio à la suite" });
    expect(add.getBoundingClientRect().left).toBeLessThan(play.getBoundingClientRect().left);
    expect(
      Math.abs(add.getBoundingClientRect().top - play.getBoundingClientRect().top),
    ).toBeLessThan(1);
    const website = c.getByRole("link", { name: "radio.example.org" });
    expect(website).toHaveAttribute("href", "https://radio.example.org/programmes");
    expect(website).toHaveAttribute("target", "_blank");
    website.addEventListener("click", (event) => event.preventDefault());
    await userEvent.tab();
    website.focus();
    expect(website).toHaveFocus();
    expect(getComputedStyle(website).color).toBe(
      getComputedStyle(c.getByRole("heading", { name: "Example Radio", level: 1 })).color,
    );
    play.focus();
    expect(getComputedStyle(website, "::after").maskImage).not.toBe("none");
    const broadcast = c.getByRole("heading", { name: "À l’antenne" }).parentElement!;
    expect(within(broadcast).getByText("Example Artist — Morning Song")).toBeVisible();
    expect(within(broadcast).getByText("First Album · 3:30")).toBeVisible();
    expect(within(broadcast).getByText("Source : AzuraCast")).toBeVisible();
    expect(c.getByTestId("plays")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: "Ajouter Example Radio à la suite" }));
    expect(c.getByTestId("added")).toHaveTextContent("1");
    expect(c.getByTestId("plays")).toHaveTextContent("0");
    c.getByRole("button", { name: "Lire Example Radio" }).focus();
    await userEvent.click(c.getByRole("button", { name: "Lire Example Radio" }));
    expect(c.getByTestId("plays")).toHaveTextContent("1");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.radioDetailChecked = "passed";
  },
};

export const FailedPlayback: Story = {
  render: () => {
    const [error, setError] = createSignal("");
    return (
      <section class="page radio-page">
        <RadioStationDetail
          station={{
            uuid: "fictional",
            name: "Example Radio",
            country: "France",
            countryCode: "FR",
            tags: "rock",
            codec: "MP3",
            bitrate: 128,
          }}
          loadLogo={() => stationLogoBytes()}
          favourite={false}
          writable={true}
          onFavourite={() => {}}
          onBack={() => {}}
          onPlay={() => setError("Le flux de la radio est indisponible.")}
          onAppend={async () => 1}
          error={error()}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByText("Site Internet")).toBeNull();
    expect(c.queryByRole("heading", { name: "À l’antenne" })).toBeNull();
    c.getByRole("button", { name: "Lire Example Radio" }).focus();
    await userEvent.click(c.getByRole("button", { name: "Lire Example Radio" }));
    expect(c.getByRole("alert")).toHaveTextContent("Le flux de la radio est indisponible.");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.radioFailureChecked = "passed";
  },
};

export const Editorial: Story = {
  render: () => {
    const station = {
      uuid: "editorial-fixture",
      name: "Example Radio",
      country: "France",
      countryCode: "FR",
      tags: "jazz",
      codec: "FLAC",
      bitrate: 800,
    };
    return (
      <section class="page radio-page">
        <RadioStationDetail
          station={station}
          loadLogo={() => stationLogoBytes()}
          onBack={() => {}}
          onPlay={() => {}}
          onAppend={async () => 1}
          favourite={false}
          writable={true}
          onFavourite={() => {}}
          presentation={
            <RadioEditorial
              station={station}
              services={{
                search: async (_language, query) => ({
                  language: "fr",
                  rows:
                    query === "Example Radio radio"
                      ? [{ pageId: 42, title: "Example Radio" }]
                      : [
                          { pageId: 46, title: "Page vide" },
                          { pageId: 45, title: "Example Broadcasting" },
                        ],
                }),
                cached: async () => null,
                article: async (_language, title) => ({
                  language: "fr",
                  pageId: title === "Example Radio" ? 42 : title === "Page vide" ? 46 : 45,
                  revision: 7,
                  title,
                  text:
                    title === "Page vide"
                      ? "== Section =="
                      : title === "Example Radio"
                        ? "== Présentation ==\n\nCette station fictive diffuse des programmes musicaux.\n\nCe texte sert uniquement à vérifier la présentation et son attribution."
                        : "Présentation de remplacement.",
                  retrievedAt: 1700000000000,
                }),
              }}
            />
          }
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("button", { name: "Rechercher sur Wikipédia" })).toBeNull();
    expect(c.queryByRole("searchbox")).toBeNull();
    expect(
      await c.findByText("Cette station fictive diffuse des programmes musicaux."),
    ).toBeVisible();
    expect(c.getByRole("link", { name: "Source : Wikipédia" })).toHaveAttribute(
      "href",
      "https://fr.wikipedia.org/w/index.php?curid=42",
    );
    expect(c.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
    const edit = c.getByRole("button", { name: "Modifier la présentation de la radio" });
    await userEvent.click(edit);
    expect(edit).toHaveAttribute("aria-expanded", "true");
    const field = c.getByRole("searchbox", { name: "Rechercher sur Wikipédia" });
    const form = c.getByRole("search");
    const submit = within(form).getByRole("button", { name: "Rechercher" });
    const bounds = form.getBoundingClientRect();
    const button = submit.getBoundingClientRect();
    const input = field.getBoundingClientRect();
    expect(Math.abs(button.width - button.height)).toBeLessThan(1);
    expect(bounds.right - button.right).toBeLessThanOrEqual(2);
    const textEdge = input.right - parseFloat(getComputedStyle(field).paddingInlineEnd);
    const lens = submit.querySelector("svg")!.getBoundingClientRect();
    expect(lens.left - textEdge).toBeLessThanOrEqual((button.width - lens.width) / 2 + 1);
    expect(Math.abs(input.top + input.height / 2 - button.top - button.height / 2)).toBeLessThan(1);
    expect(bounds.top - edit.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(8);
    await userEvent.clear(field);
    expect(submit).toBeDisabled();
    await userEvent.type(field, "Example Broadcasting");
    await userEvent.click(submit);
    const result = await c.findByRole("button", { name: "Page vide" });
    expect(
      result.getBoundingClientRect().top - form.getBoundingClientRect().bottom,
    ).toBeGreaterThanOrEqual(8);
    await userEvent.click(result);
    expect(
      await c.findByText("Cet article ne contient pas de présentation lisible."),
    ).toBeVisible();
    expect(c.getByText("Cette station fictive diffuse des programmes musicaux.")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Example Broadcasting" }));
    expect(await c.findByText("Présentation de remplacement.")).toBeVisible();
    await waitFor(() => expect(edit).toHaveAttribute("aria-expanded", "false"));
    expect(c.getByRole("link", { name: "Source : Wikipédia" })).toHaveAttribute(
      "href",
      "https://fr.wikipedia.org/w/index.php?curid=45",
    );
    await userEvent.click(edit);
    expect(c.queryByText("Aucun résultat.")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    expect(await c.findByRole("button", { name: "Example Broadcasting" })).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.radioEditorialChecked = "passed";
  },
};

export const EditorialLoading: Story = {
  render: () => {
    let finish: (() => void) | undefined;
    return (
      <section class="page radio-page">
        <RadioEditorial
          station={{
            uuid: "delayed-editorial",
            name: "Example Radio",
            country: "France",
            tags: "rock",
            codec: "MP3",
            bitrate: 128,
          }}
          services={{
            search: async () => ({
              language: "fr",
              rows: [{ pageId: 43, title: "Example Radio" }],
            }),
            cached: async () => null,
            article: () =>
              new Promise((resolve) => {
                finish = () =>
                  resolve({
                    language: "fr",
                    pageId: 43,
                    revision: 1,
                    title: "Example Radio",
                    text: "A delayed station description.",
                    retrievedAt: 1700000000000,
                  });
              }),
          }}
        />
        <button onClick={() => finish?.()}>Finish fixture</button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(
        c.getByRole("status", { name: "Chargement de la présentation de la radio…" }),
      ).toBeVisible(),
    );
    const box = canvasElement.querySelector(".radio-editorial-loading")!.getBoundingClientRect(),
      spinner = canvasElement.querySelector(".spinner")!.getBoundingClientRect();
    expect(Math.abs(box.left + box.width / 2 - spinner.left - spinner.width / 2)).toBeLessThan(1);
    expect(Math.abs(box.top + box.height / 2 - spinner.top - spinner.height / 2)).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Finish fixture" }));
    await waitFor(() => expect(c.getByText("A delayed station description.")).toBeVisible());
    expect(c.queryByRole("status")).toBeNull();
    canvasElement.dataset.radioLoaderChecked = "passed";
  },
};

export const EditorialFallback: Story = {
  render: () => (
    <section class="page radio-page">
      <RadioEditorial
        station={{
          uuid: "manual-editorial",
          name: "Example Radio",
          country: "France",
          tags: "rock",
          codec: "MP3",
          bitrate: 128,
        }}
        services={{
          search: async (_language, query) => ({
            language: "fr",
            rows:
              query === "Example Radio radio"
                ? []
                : [{ pageId: 44, title: "Example Broadcasting" }],
          }),
          cached: async () => null,
          article: async () => ({
            language: "fr",
            pageId: 44,
            revision: 1,
            title: "Example Broadcasting",
            text: "Une présentation choisie par l’utilisateur.",
            retrievedAt: 1700000000000,
          }),
        }}
      />
    </section>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Rechercher sur Wikipédia" }));
    const field = c.getByRole("searchbox", { name: "Rechercher sur Wikipédia" });
    expect(field).toHaveValue("Example Radio radio");
    await userEvent.clear(field);
    await userEvent.type(field, "Example Broadcasting{Enter}");
    await userEvent.click(await c.findByRole("button", { name: "Example Broadcasting" }));
    expect(await c.findByText("Une présentation choisie par l’utilisateur.")).toBeVisible();
    expect(c.queryByRole("searchbox")).toBeNull();
    expect(c.getByRole("link", { name: "Source : Wikipédia" })).toHaveAttribute(
      "href",
      "https://fr.wikipedia.org/w/index.php?curid=44",
    );
    canvasElement.dataset.radioFallbackChecked = "passed";
  },
};

export const PersonalNotesNarrow: Story = {
  render: () => {
    const [saved, setSaved] = createSignal(""),
      [writes, setWrites] = createSignal(0);
    const station = {
      uuid: "10000000-0000-4000-8000-000000000001",
      name: "Example Radio",
      country: "France",
      countryCode: "FR",
      tags: "rock, metal",
      codec: "MP3",
      bitrate: 128,
    };
    const scope = {
      station: station.uuid,
      source: "local",
      session: {
        nativeSession: "1",
        server: "http://localhost:39081",
        account: { id: "listener", username: "listener", role: "listener" },
      },
    } as const;
    return (
      <div data-testid="radio-note-frame" style={{ width: "320px", "max-width": "100%" }}>
        <section class="page radio-page">
          <RadioStationDetail
            station={station}
            loadLogo={() => stationLogoBytes()}
            favourite={false}
            writable={true}
            onFavourite={() => {}}
            onBack={() => {}}
            onPlay={() => {}}
            onAppend={async () => 1}
            notes={
              <RadioStationNotes
                scope={scope}
                request={async (held, edit) => {
                  if (
                    held.station !== scope.station ||
                    held.source !== scope.source ||
                    held.session !== scope.session ||
                    (edit && edit.expected !== saved())
                  )
                    throw new Error("Fixture note scope or revision mismatch");
                  if (edit) {
                    setSaved(edit.note);
                    setWrites((value) => value + 1);
                  }
                  return { note: saved() };
                }}
              />
            }
          />
        </section>
        <output data-testid="saved-note" hidden>
          {saved()}
        </output>
        <output data-testid="note-writes" hidden>
          {writes()}
        </output>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const note = "Émission de jazz le soir.\nRetrouver la session acoustique.";
    const frame = canvas.getByTestId("radio-note-frame");
    const edit = () => canvas.findByRole("button", { name: t("Modifier la note") });
    const textarea = () => canvas.getByRole("textbox", { name: t("Note personnelle") });
    const save = () => canvas.getByRole("button", { name: t("Enregistrer") });
    const cancel = () => canvas.getByRole("button", { name: t("Annuler") });
    const writes = canvas.getByTestId("note-writes");
    const title = canvas.getByRole("heading", { name: t("Notes personnelles") });
    expect(title).toBeVisible();
    const notes = within(title.closest("section")!);
    expect(canvas.queryByRole("textbox")).toBeNull();

    await userEvent.click(await edit());
    const field = textarea();
    await waitFor(() => expect(field).toHaveFocus());
    const bounds = frame.getBoundingClientRect();
    for (const control of [field, save(), cancel()]) {
      const box = control.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1);
      expect(box.right).toBeLessThanOrEqual(bounds.right + 1);
    }
    expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth + 1);
    await userEvent.type(field, note.replace("\n", "{Enter}"));
    expect(field).toHaveValue(note);
    expect(writes).toHaveTextContent("0");
    await userEvent.click(save());
    await waitFor(() => expect(canvas.getByTestId("saved-note").textContent).toBe(note));
    await waitFor(async () => expect(await edit()).toHaveFocus());
    expect(writes).toHaveTextContent("1");
    expect(notes.getByText(/Retrouver la session acoustique/)).toBeVisible();

    await userEvent.click(await edit());
    expect(textarea()).toHaveValue(note);
    await userEvent.type(textarea(), "Brouillon à annuler.");
    await userEvent.click(cancel());
    await waitFor(async () => expect(await edit()).toHaveFocus());
    expect(canvas.getByTestId("saved-note").textContent).toBe(note);
    expect(writes).toHaveTextContent("1");

    await userEvent.click(await edit());
    await userEvent.clear(textarea());
    await userEvent.click(save());
    await waitFor(() => expect(writes).toHaveTextContent("2"));
    await waitFor(async () => expect(await edit()).toHaveFocus());
    expect(canvas.getByTestId("saved-note").textContent).toBe("");
    expect(notes.queryByText(/Retrouver la session acoustique/)).toBeNull();
    expect(canvas.queryByRole("textbox")).toBeNull();
    const pencil = await edit();
    pencil.blur();
    const probe = document.createElement("span");
    probe.style.color = "var(--border)";
    pencil.append(probe);
    expect(getComputedStyle(pencil).borderTopColor).toBe(getComputedStyle(probe).color);
    probe.remove();
    await userEvent.tab();
    pencil.focus();
    expect(getComputedStyle(pencil).borderTopColor).toBe(getComputedStyle(pencil).color);
    canvasElement.dataset.radioNotesChecked = "passed";
  },
};

export const Listening: Story = {
  render: () => {
    const [onAir, setOnAir] = createSignal("");
    const [replays, setReplays] = createSignal(0);
    const [copied, setCopied] = createSignal("");
    return (
      <>
        <button onClick={() => setOnAir(onAir() ? "" : "Passage")}>Programme</button>
        <button onClick={() => setOnAir("Sans pochette")}>Sans pochette</button>
        <div class="playback-main" style={{ height: "min(72vh, 620px)" }}>
          <div class="playback-stage">
            <PlaybackRadio
              onCopy={async (text) => {
                setCopied(text);
              }}
              station={{
                uuid: "fixture",
                name: "Radio Exemple",
                country: "France",
                tags: "rock",
                codec: "AAC",
                bitrate: 128,
              }}
              track={onAir() ? { title: "Exemple - " + onAir(), source: "icy" } : undefined}
              loadLogo={() => stationLogoBytes()}
              lookup={async (_artist, title) =>
                title === "Passage"
                  ? {
                      url: "https://music.apple.com/fr/album/example/1",
                      artwork:
                        "data:image/svg+xml," +
                        encodeURIComponent(
                          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" fill="#17354a"/><circle cx="158" cy="91" r="50" fill="#dcba86"/><path fill="#477479" d="M0 175L106 80L160 140L190 119L240 160V240H0Z"/><text x="14" y="218" fill="white" font-family="sans-serif" font-size="25">PASSAGE</text></svg>',
                        ),
                    }
                  : null
              }
            />
          </div>
        </div>
        <HistoryNowPlaying
          item={{ title: "Radio Exemple" }}
          kind="radio"
          context={onAir() ? "Exemple — " + onAir() : undefined}
          paused={false}
          disabled={false}
          onResume={() => {}}
        />
        <ul class="personal-list">
          <HistoryExternalRow
            kind="radio"
            name="Radio Exemple"
            onPlay={() => setReplays(replays() + 1)}
            at={1700000000}
            duration={4000}
            items={["Exemple — Passage"]}
          />
        </ul>
        <output aria-label="Texte copié">{copied()}</output>
        <output aria-label="Station relancée">{replays()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("heading", { name: "Radio Exemple" });
    expect(c.getByText("Radio en direct").innerText).toBe("RADIO EN DIRECT");
    const station = within(canvasElement.querySelector(".history-external-row")!);
    await userEvent.click(station.getByRole("button", { name: "Radio Exemple" }));
    expect(c.getByLabelText("Station relancée")).toHaveTextContent("1");
    const details = canvasElement.querySelector("details")!;
    expect(details.open).toBe(false);
    const visit = canvasElement.querySelector(".history-external-row .history-visit")!;
    const visitTop = visit.getBoundingClientRect().top + window.scrollY;
    await userEvent.click(c.getByText("Pistes diffusées"));
    expect(details.open).toBe(true);
    expect(Math.abs(visit.getBoundingClientRect().top + window.scrollY - visitTop)).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Programme" }));
    await c.findByRole("heading", { name: "Passage" });
    const current = within(canvasElement.querySelector(".history-current")!);
    expect(current.getByText("Écoute en cours")).toBeVisible();
    expect(current.getByText("Exemple — Passage")).toBeVisible();
    const store = await c.findByRole("link", { name: "Voir cette piste sur l’iTunes Store" });
    const copy = c.getByRole("button", { name: "Copier l’artiste et le titre" });
    const facts = canvasElement
      .querySelector(".radio-programme-facts > p")!
      .getBoundingClientRect();
    const copyBox = copy.getBoundingClientRect();
    expect(Math.abs(copyBox.top + copyBox.height / 2 - facts.top - facts.height / 2)).toBeLessThan(
      1,
    );
    expect(copyBox.left).toBeGreaterThan(facts.right);
    expect(store.getBoundingClientRect().top).toBeGreaterThanOrEqual(copyBox.bottom);
    await userEvent.click(copy);
    expect(c.getByLabelText("Texte copié")).toHaveTextContent("Exemple — Passage");
    expect(canvasElement.querySelector(".copy-text-feedback")!).toHaveTextContent("Copié");
    await userEvent.click(c.getByRole("button", { name: "Sans pochette" }));
    await c.findByRole("heading", { name: "Sans pochette" });
    await waitFor(() =>
      expect(
        canvasElement.querySelector<HTMLImageElement>(".external-programme-art .station-logo img")
          ?.naturalWidth,
      ).toBe(40),
    );
    expect(c.queryByRole("link", { name: "Voir cette piste sur l’iTunes Store" })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Copier l’artiste et le titre" }));
    expect(c.getByLabelText("Texte copié")).toHaveTextContent("Exemple — Sans pochette");
    await userEvent.click(c.getByRole("button", { name: "Programme" }));
    await c.findByRole("heading", { name: "Radio Exemple" });
    expect(c.queryByRole("link", { name: "Voir cette piste sur l’iTunes Store" })).toBeNull();
    canvasElement.dataset.radioProgramme = "passed";
  },
};

export const StreamQualities: Story = {
  render: () => {
    const original = {
      uuid: "12345678-1234-1234-1234-123456789001",
      name: "Example Radio",
      country: "France",
      countryCode: "FR",
      website: "https://radio.example.org",
      codec: "MP3",
      bitrate: 128,
      tags: "rock",
    };
    const [station, setStation] = createSignal(original);
    return (
      <section class="page radio-page">
        <h1>{station().name}</h1>
        <RadioStreams
          station={station()}
          onChoose={setStation}
          request={async () => [
            { stationuuid: original.uuid, ...original, homepage: original.website },
            {
              ...original,
              stationuuid: "12345678-1234-1234-1234-123456789002",
              name: "Example Radio [AAC 64k]",
              codec: "AAC",
              bitrate: 64,
              homepage: original.website,
              countrycode: "FR",
            },
            {
              ...original,
              stationuuid: "12345678-1234-1234-1234-123456789003",
              name: "Example Radio [FLAC 1411k]",
              codec: "FLAC",
              bitrate: 1411,
              homepage: original.website,
              countrycode: "FR",
            },
          ]}
        />
        <output>
          {station().codec} {station().bitrate}
        </output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("button", { name: "Choisir un flux" })).toBeNull();
    const select = await canvas.findByRole("combobox", { name: "Qualité du flux" });
    await userEvent.click(select);
    await userEvent.click(within(document.body).getByRole("option", { name: "AAC · 64 kbit/s" }));
    expect(select).toHaveTextContent("AAC · 64 kbit/s");
    expect(select.getBoundingClientRect().width).toBeLessThan(280);
    expect(canvas.getByText("AAC 64")).toBeVisible();
    const box = canvasElement.getBoundingClientRect();
    expect(select.getBoundingClientRect().right).toBeLessThanOrEqual(box.right + 1);
    canvasElement.dataset.streamQualitiesChecked = "passed";
  },
};

export const ArtistPhotoFallback: Story = {
  render: () => (
    <PlaybackRadio
      station={{
        uuid: "12345678-1234-1234-1234-123456789001",
        name: "Example Radio",
        country: "France",
        codec: "AAC",
        bitrate: 128,
        tags: "",
      }}
      track={{ artist: "Exemple", title: "Passage", source: "icy" }}
      onCopy={async () => {}}
      lookup={async () => ({
        kind: "artist",
        artwork:
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="#526e68"/></svg>',
          ),
        url: "https://www.deezer.com/artist/42",
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      await canvas.findByRole("link", { name: "Photo de l’artiste · Deezer" }),
    ).toHaveAttribute("href", "https://www.deezer.com/artist/42");
    expect(canvas.queryByRole("img", { name: "Voir cette piste sur l’iTunes Store" })).toBeNull();
    expect(canvas.getByRole("img", { name: "Exemple" })).toBeVisible();
    canvasElement.dataset.artistPhotoChecked = "passed";
  },
};

export const SingleStream: Story = {
  render: () => (
    <RadioStreams
      station={{
        uuid: "12345678-1234-1234-1234-123456789001",
        name: "Example Radio",
        country: "France",
        countryCode: "FR",
        website: "https://radio.example.org",
        codec: "MP3",
        bitrate: 128,
        tags: "rock",
      }}
      request={async () => []}
      onChoose={() => {}}
    />
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(
        within(canvasElement).queryByText("Recherche des flux disponibles…"),
      ).not.toBeVisible(),
    );
    expect(within(canvasElement).queryByRole("combobox")).toBeNull();
    expect(canvasElement.querySelectorAll("button").length).toBe(0);
    canvasElement.dataset.singleStreamChecked = "passed";
  },
};

export const UnknownStreamFacts: Story = {
  render: () => {
    const original = {
      stationuuid: "12345678-1234-1234-1234-123456789001",
      name: "Example Radio",
      country: "France",
      countrycode: "FR",
      homepage: "https://radio.example.org",
      codec: "UNKNOWN",
      bitrate: 0,
      tags: "rock",
    };
    const [station, setStation] = createSignal(parseStations([original]).stations[0]!);
    return (
      <RadioStreams
        station={station()}
        onChoose={setStation}
        request={async () => [
          original,
          {
            ...original,
            stationuuid: "12345678-1234-1234-1234-123456789002",
            codec: "AAC",
            bitrate: 64,
          },
        ]}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const select = await within(canvasElement).findByRole("combobox", { name: "Qualité du flux" });
    expect(select).toHaveTextContent("Format inconnu · Débit inconnu");
    expect(select).not.toHaveTextContent("UNKNOWN");
    canvasElement.dataset.unknownStreamFactsChecked = "passed";
  },
};
