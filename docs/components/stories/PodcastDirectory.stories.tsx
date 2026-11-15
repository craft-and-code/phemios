import { createSignal, onCleanup, Show } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { PodcastDirectoryView } from "../../../src/components/PodcastDirectoryView";
import { PodcastGallery } from "../../../src/components/PodcastGallery";
import { RadioStationGallery } from "../../../src/components/RadioStationGallery";
import { createPodcastDirectory } from "../../../src/podcasts/directory";
import { t } from "../../../src/i18n";
const artwork = (color: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${color}"/><circle cx="100" cy="100" r="52" fill="none" stroke="#edeee8" stroke-width="4"/><path d="M70 105h60M100 75v60" stroke="#edeee8" stroke-width="4"/></svg>`)}`;
const items = [
  "Les découvertes du jour",
  "Une très longue promenade au fil des histoires et des sciences",
  "Rencontres",
  "Les coulisses",
].map((title, index) => ({
  id: String(index + 1),
  title,
  author: "Studio fictif",
  url: `https://podcasts.apple.com/fr/podcast/id${index + 1}`,
  artwork: index === 3 ? null : artwork(["#193d43", "#65423d", "#3c436b"][index]!),
}));
const meta = {
  title: "Media/PodcastDirectory",
  component: PodcastDirectoryView,
  args: {
    country: "fr",
    term: "",
    data: { country: "fr", term: "", items, skipped: 0 },
    busy: false,
    error: "",
    available: true,
    canSubscribe: true,
    subscribing: false,
    onCountry: () => {},
    onTerm: () => {},
    onSearch: () => {},
    onRefresh: () => {},
    onChoose: () => {},
  },
  render: (args) => {
    const [country, setCountry] = createSignal(args.country),
      [term, setTerm] = createSignal(args.term),
      [chosen, setChosen] = createSignal("");
    return (
      <div style={{ width: "100%" }}>
        <PodcastDirectoryView
          {...args}
          country={country()}
          term={term()}
          onCountry={setCountry}
          onTerm={setTerm}
          onChoose={(show) => setChosen(show.title)}
        />
        <output>{chosen()}</output>
      </div>
    );
  },
} satisfies Meta<typeof PodcastDirectoryView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const RadioArtworkParity: Story = {
  render: () => (
    <>
      <PodcastGallery items={items} onSelect={() => {}} />
      <RadioStationGallery
        stations={items.map((show) => ({
          uuid: show.id,
          name: show.title,
          country: "France",
          countryCode: "FR",
          tags: "Musique",
          codec: "MP3",
          bitrate: 128,
          ...(show.artwork ? { image: show.artwork } : {}),
        }))}
        onPlay={() => {}}
      />
    </>
  ),
  play: async ({ canvasElement }) => {
    const podcasts = canvasElement.querySelectorAll(".podcast-directory-artwork");
    const radios = canvasElement.querySelectorAll(".radio-cover");
    expect(podcasts.length).toBe(radios.length);
    podcasts.forEach((podcast, index) => {
      const a = podcast.getBoundingClientRect(),
        b = radios[index]!.getBoundingClientRect();
      expect(a.width).toBeGreaterThan(0);
      expect(a.width).toBeCloseTo(b.width, 0);
      expect(a.height).toBeCloseTo(b.height, 0);
    });
    canvasElement.dataset.radioArtworkParity = "passed";
  },
};
export const Covers: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      input = canvas.getByRole("searchbox"),
      search = canvas.getByRole("button", { name: t("Rechercher") }),
      country = canvas.getByRole("combobox", { name: t("Pays du catalogue podcasts") });
    const a = input.getBoundingClientRect(),
      b = search.getBoundingClientRect();
    if (Math.abs(a.top - b.top) < 2) expect(Math.abs(a.bottom - b.bottom)).toBeLessThan(1);
    expect(Math.abs(a.height - b.height)).toBeLessThan(1);
    expect(country.getBoundingClientRect().height).toBe(a.height);
    const grid = canvasElement.querySelector(".podcast-directory-grid")!;
    expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth + 1);
    for (const card of canvasElement.querySelectorAll(".podcast-directory-artwork")) {
      const r = card.getBoundingClientRect();
      expect(Math.abs(r.width - r.height)).toBeLessThan(1);
    }
    for (const card of canvasElement.querySelectorAll(".podcast-directory-card")) {
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
      const choice = card.querySelector(".podcast-directory-choice")!.getBoundingClientRect();
      const source = card.querySelector(".podcast-directory-source")!.getBoundingClientRect();
      expect(source.top - choice.bottom).toBeGreaterThanOrEqual(8);
      expect(source.top - choice.bottom).toBeLessThanOrEqual(12);
    }
    canvasElement.dataset.directoryChecked = "passed";
    await userEvent.type(input, "science");
    expect(input).toHaveValue("science");
    await userEvent.click(
      canvas.getByRole("button", { name: t("Consulter {0}", items[0]!.title) }),
    );
    expect(canvas.getByRole("status")).toHaveTextContent(items[0]!.title);
  },
};
export const Narrow: Story = {
  ...Covers,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
export const Loading: Story = { args: { busy: true, data: undefined } };
export const Unavailable: Story = {
  args: { available: false, data: undefined },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("combobox", { name: t("Pays du catalogue podcasts") })).toBeDisabled();
    expect(canvas.getByRole("button", { name: t("Rechercher") })).toBeDisabled();
  },
};
export const ReadOnly: Story = {
  args: { canSubscribe: false },
  play: ({ canvasElement }) => {
    expect(
      within(canvasElement).getByRole("button", { name: t("Consulter {0}", items[0]!.title) }),
    ).toBeEnabled();
  },
};
export const Subscribing: Story = {
  args: { subscribing: true },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: t("Rechercher") })).toBeDisabled();
    expect(canvas.getByText(t("Chargement du podcast…"))).toBeVisible();
  },
};
export const Gallery: Story = {};

export const RefreshingRetainsCards: Story = {
  args: { busy: true },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("button", { name: t("Consulter {0}", items[0]!.title) })).toBeDisabled();
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(4);
    canvasElement.dataset.directoryRecoveryChecked = "passed";
  },
};
export const FailedRefreshRetainsCards: Story = {
  render: (args) => {
    let requests = 0;
    const directory = createPodcastDirectory(
      () => "fixture-account",
      async () => {
        if (requests++) throw Error("Apple fixture unavailable");
        return {
          country: "fr",
          term: "",
          skipped: 0,
          items: items.map((row) => ({ ...row, artwork: null })),
        };
      },
    );
    void directory.load("fr", "");
    return (
      <PodcastDirectoryView
        {...args}
        data={directory.data()}
        busy={directory.busy()}
        error={directory.error()}
        onRefresh={() => void directory.load("fr", "", true)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(4),
    );
    await userEvent.click(c.getByRole("button", { name: t("Actualiser les podcasts") }));
    await waitFor(() =>
      expect(
        c.getByText(
          t("L’actualisation a échoué. Les derniers résultats chargés restent affichés."),
        ),
      ).toBeVisible(),
    );
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(4);
    expect(c.getByRole("button", { name: t("Consulter {0}", items[0]!.title) })).toBeEnabled();
    canvasElement.dataset.directoryRecoveryChecked = "passed";
  },
};

export const NavigationRetainsSearch: Story = {
  render: (args) => {
    const [visible, setVisible] = createSignal(true),
      [reads, setReads] = createSignal(0);
    const directory = createPodcastDirectory(
      () => "fixture-owner",
      async (country, term) => {
        setReads((n) => n + 1);
        return {
          country,
          term,
          skipped: 0,
          items: items.map((row) => ({ ...row, artwork: null })),
        };
      },
    );
    function Page() {
      onCleanup(directory.cancel);
      return (
        <PodcastDirectoryView
          {...args}
          country={directory.country()}
          term={directory.term()}
          data={directory.data()}
          busy={directory.busy()}
          error={directory.error()}
          onTerm={directory.setTerm}
          onCountry={directory.setCountry}
          onSearch={() => void directory.load(directory.country(), directory.term())}
        />
      );
    }
    return (
      <>
        <button onClick={() => setVisible(!visible())}>Navigate away/back</button>
        <Show when={visible()}>
          <Page />
        </Show>
        <output aria-label="Directory reads">{reads()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(c.getByRole("searchbox"), "science");
    await userEvent.click(c.getByRole("button", { name: t("Rechercher") }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(4),
    );
    await userEvent.click(c.getByRole("button", { name: "Navigate away/back" }));
    expect(c.queryByRole("searchbox")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Navigate away/back" }));
    expect(c.getByRole("searchbox")).toHaveValue("science");
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(4);
    expect(c.getByLabelText("Directory reads")).toHaveTextContent("1");
    canvasElement.dataset.directoryChecked = "passed";
  },
};

export const RetryKeepsSubmittedSearch: Story = {
  args: { data: undefined },
  render: (args) => {
    let requests = 0;
    const directory = createPodcastDirectory(
      () => "fixture-account",
      async (country, term) => {
        if (!requests++) throw Error("Apple fixture unavailable");
        return {
          country,
          term,
          skipped: 0,
          items: items.map((row) => ({
            ...row,
            title: requests > 2 ? row.title + " (actualisé)" : row.title,
            artwork: null,
          })),
        };
      },
    );
    void directory.load("fr", "science");
    return (
      <PodcastDirectoryView
        {...args}
        term={directory.term()}
        data={directory.data()}
        busy={directory.busy()}
        error={directory.error()}
        onTerm={directory.setTerm}
        onReload={() => void directory.reload()}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const retry = await c.findByRole("button", { name: t("Réessayer") });
    await userEvent.click(retry);
    const first = await c.findByRole("button", { name: t("Consulter {0}", items[0]!.title) });
    expect(c.getByRole("heading", { name: t("Résultats de recherche") })).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: t("Actualiser les podcasts") }));
    const refreshed = await c.findByRole("button", {
      name: t("Consulter {0}", items[0]!.title + " (actualisé)"),
    });
    expect(refreshed).toBe(first);
    canvasElement.dataset.directoryRetryChecked = "passed";
  },
};
