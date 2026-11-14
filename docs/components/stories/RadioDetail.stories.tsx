import { RadioEditorial } from "../../../src/components/RadioEditorial";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createSignal } from "solid-js";
import { RadioStationDetail } from "../../../src/components/RadioStationDetail";
import { stationLogoBytes } from "../fixtures/station-logo";
const meta = { title: "Media/RadioDetail", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Station: Story = {
  render: () => {
    const [plays, setPlays] = createSignal(0),
      [added, setAdded] = createSignal(0);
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
    const actions = canvasElement.querySelector(".radio-detail-hero .settings-actions")!;
    expect(actions.getBoundingClientRect().top).toBeGreaterThan(
      facts.getBoundingClientRect().bottom,
    );
    const website = c.getByRole("link", { name: "radio.example.org" });
    expect(website).toHaveAttribute("href", "https://radio.example.org/programmes");
    expect(website).toHaveAttribute("target", "_blank");
    expect(getComputedStyle(website, "::after").maskImage).not.toBe("none");
    const broadcast = c.getByRole("heading", { name: "À l’antenne" }).parentElement!;
    expect(within(broadcast).getByText("Example Artist — Morning Song")).toBeVisible();
    expect(within(broadcast).getByText("First Album · 3:30")).toBeVisible();
    expect(within(broadcast).getByText("Source : AzuraCast")).toBeVisible();
    expect(c.getByTestId("plays")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: "Ajouter à la liste de lecture" }));
    expect(c.getByTestId("added")).toHaveTextContent("1");
    expect(c.getByTestId("plays")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: "Écouter" }));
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
    await userEvent.click(c.getByRole("button", { name: "Écouter" }));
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
