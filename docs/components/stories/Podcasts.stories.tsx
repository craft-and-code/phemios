import { createMemo, createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { PodcastsView } from "../../../src/components/PodcastsView";
import { PodcastGallery } from "../../../src/components/PodcastGallery";
import { PodcastDirectoryView } from "../../../src/components/PodcastDirectoryView";
import { PodcastPreview } from "../../../src/components/PodcastPreview";
import { PodcastFeedDialog } from "../../../src/components/PodcastFeedDialog";
import { PodcastEpisodeList } from "../../../src/components/PodcastEpisodeList";
import { Icon } from "../../../src/components/Icon";
import { createPodcastReader } from "../../../src/podcasts/reader";
import type { Podcast } from "../../../src/podcasts/feed";
import { t } from "../../../src/i18n";
const shows = Array.from({ length: 14 }, (_, i) => ({
  id: String(i + 1),
  title:
    ["Les coulisses du son", "Dans les sillons", "Fréquences libres", "La fabrique musicale"][
      i % 4
    ]! + (i > 3 ? ` ${i + 1}` : ""),
  author: "Studio fictif",
  url: `https://example.org/feed-${i + 1}.xml`,
  artwork: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="${["#264c48", "#663c32", "#303451", "#5a5643"][i % 4]}"/><stop offset="1" stop-color="#8c9867"/></linearGradient></defs><rect width="200" height="200" fill="url(#a)"/><circle cx="100" cy="100" r="68" fill="none" stroke="#e0edca" opacity=".4"/><text x="100" y="110" text-anchor="middle" fill="#f0f3e9" font-family="sans-serif" font-size="28">SON ${i + 1}</text></svg>`)}`,
}));
function Scenario(props: { readOnly?: boolean; failFeed?: boolean }) {
  const [discover, setDiscover] = createSignal(false),
    [feeds, setFeeds] = createSignal<Podcast[]>([]),
    [selected, select] = createSignal(""),
    [preview, setPreview] = createSignal<Podcast>(),
    [chosen, choose] = createSignal(""),
    [dialog, setDialog] = createSignal(false),
    [url, setUrl] = createSignal(""),
    [term, setTerm] = createSignal(""),
    [search, setSearch] = createSignal(""),
    [reads, setReads] = createSignal(0),
    [saves, setSaves] = createSignal(0),
    [plays, setPlays] = createSignal(0);
  const reader = createPodcastReader({
    owner: () => "fictional-account",
    selected,
    writable: () => !props.readOnly,
    capture: () => ({
      current: () => true,
      save: async (feed) => {
        setSaves((n) => n + 1);
        setFeeds((rows) => [...rows.filter((r) => r.url !== feed.url), feed]);
        return true;
      },
    }),
    resolve: async (value) => value,
    read: async (value) => {
      setReads((n) => n + 1);
      if (props.failFeed) throw Error("Fixture feed unavailable");
      const show = shows.find((row) => row.url === value)!;
      return `<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>${show.title}</title><itunes:author>Studio fictif</itunes:author>${["Dans le studio", "L’album qui a tout changé", "La prise parfaite"].map((title, index) => `<item><title>${title}</title><description>Une rencontre pour parler musique et création.</description><itunes:duration>42:10</itunes:duration><pubDate>Wed, 04 Nov 2026 10:00:00 GMT</pubDate><enclosure url="https://example.org/audio-${index}.mp3" type="audio/mpeg"/></item>`).join("")}</channel></rss>`;
    },
    allowed: () => true,
    previewed: (feed) => {
      const image = shows.find((r) => r.url === feed.url)?.artwork;
      setPreview(image ? { ...feed, image } : feed);
      setDialog(false);
    },
    saved: (feed) => {
      select(feed.url);
      setPreview(undefined);
      setDiscover(false);
    },
  });
  const cards = createMemo(() =>
    feeds().map((feed) => ({ ...feed, artwork: shows.find((r) => r.url === feed.url)?.artwork })),
  );
  const data = createMemo(() => ({
    country: "fr",
    term: search(),
    skipped: 0,
    items: shows.filter((row) =>
      row.title.toLocaleLowerCase().includes(search().toLocaleLowerCase()),
    ),
  }));
  const active = () =>
    preview() ?? (!discover() ? feeds().find((row) => row.url === selected()) : undefined);
  return (
    <>
      <PodcastsView
        discover={discover()}
        busy={!!reader.busy()}
        feeds={cards()}
        selected={preview()?.url ?? selected()}
        onDiscover={(value) => {
          reader.cancel();
          setPreview(undefined);
          setDiscover(value);
        }}
        onSelect={(value) => {
          setPreview(undefined);
          select(value);
        }}
        onOpenFeed={() => setDialog(true)}
        discovery={
          <Show when={discover()}>
            <PodcastDirectoryView
              country="fr"
              term={term()}
              data={data()}
              busy={false}
              error=""
              available
              canSubscribe={!props.readOnly}
              subscribing={!!reader.busy()}
              selected={chosen()}
              onCountry={() => {}}
              onTerm={setTerm}
              onSearch={() => setSearch(term())}
              onRefresh={() => {
                setTerm("");
                setSearch("");
              }}
              onChoose={(show) => {
                choose(show.url);
                void reader.load(show.url, "preview");
              }}
            />
          </Show>
        }
        detail={
          <Show when={active()}>
            {(feed) => (
              <PodcastPreview
                feed={feed()}
                subscribed={feeds().some((r) => r.url === feed().url)}
                canSubscribe={!props.readOnly}
                busy={reader.busy() === "subscribe"}
                onSubscribe={() => void reader.subscribe(feed())}
                onBack={() => setPreview(undefined)}
              >
                <PodcastEpisodeList
                  episodes={feed().episodes}
                  scope={feed().url}
                  actions={(row) => (
                    <button
                      class="icon-button quiet"
                      aria-label={t("Lire {0}", row.title)}
                      onClick={() => setPlays((n) => n + 1)}
                    >
                      <Icon name="play" />
                    </button>
                  )}
                />
              </PodcastPreview>
            )}
          </Show>
        }
      />
      <Show when={dialog()}>
        <PodcastFeedDialog
          url={url()}
          busy={!!reader.busy()}
          disabled={!!reader.busy()}
          error={reader.error()}
          onInput={setUrl}
          onPreview={() => void reader.load(url(), "preview")}
          onClose={() => {
            reader.cancel();
            setDialog(false);
          }}
        />
      </Show>
      <output aria-label="Reads">{reads()}</output>
      <output aria-label="Saves">{saves()}</output>
      <output aria-label="Plays">{plays()}</output>
    </>
  );
}
const meta = {
  title: "Media/Podcasts",
  component: Scenario,
  args: { readOnly: false, failFeed: false },
} satisfies Meta<typeof Scenario>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Exploration: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByLabelText("Reads")).toHaveTextContent("0");
    expect(c.queryByRole("region", { name: t("Découvrir des podcasts") })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: t("Découvrir") }));
    await userEvent.click(c.getByRole("button", { name: t("Consulter {0}", shows[0]!.title) }));
    await waitFor(() =>
      expect(c.getByRole("region", { name: t("Aperçu du podcast") })).toBeVisible(),
    );
    expect(c.getByRole("region", { name: t("Découvrir des podcasts") })).toBeVisible();
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", "Dans le studio") }));
    expect(c.getByLabelText("Plays")).toHaveTextContent("1");
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    const preview = c.getByRole("region", { name: t("Aperçu du podcast") });
    expect(preview.getBoundingClientRect().top).toBeGreaterThan(
      canvasElement.querySelector(".podcast-gallery")!.getBoundingClientRect().bottom,
    );
    for (const node of canvasElement.querySelectorAll(
      ".podcast-directory-grid, .podcast-preview, .podcast-preview-heading",
    ))
      expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
    for (const art of canvasElement.querySelectorAll(".podcast-directory-artwork")) {
      const box = art.getBoundingClientRect();
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    }
    await userEvent.click(within(preview).getByRole("button", { name: t("S’abonner") }));
    await waitFor(() => expect(c.getByText(t("Déjà abonné"))).toBeVisible());
    expect(c.getByLabelText("Reads")).toHaveTextContent("1");
    expect(c.getByLabelText("Saves")).toHaveTextContent("1");
    canvasElement.dataset.podcastsChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Exploration,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Découvrir") }));
    await userEvent.click(c.getByRole("button", { name: t("Consulter {0}", shows[0]!.title) }));
    await waitFor(() => expect(c.getByRole("button", { name: t("S’abonner") })).toBeDisabled());
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", "Dans le studio") }));
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    expect(c.getByLabelText("Plays")).toHaveTextContent("1");
    canvasElement.dataset.podcastsChecked = "passed";
  },
};
export const DirectoryPaging: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Découvrir") }));
    const directory = c.getByRole("region", { name: t("Découvrir des podcasts") });
    await userEvent.click(within(directory).getByRole("button", { name: t("Suivant") }));
    expect(directory.querySelectorAll(".podcast-directory-card")).toHaveLength(2);
    await userEvent.type(within(directory).getByRole("searchbox"), shows[0]!.title);
    await userEvent.click(within(directory).getByRole("button", { name: t("Rechercher") }));
    expect(directory.querySelectorAll(".podcast-directory-card")).toHaveLength(4);
    expect(within(directory).queryByRole("button", { name: t("Suivant") })).toBeNull();
    canvasElement.dataset.podcastsChecked = "passed";
  },
};
export const FeedFailure: Story = {
  args: { failFeed: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Ouvrir un flux") }));
    const dialog = within(document.body).getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), shows[0]!.url);
    await userEvent.click(
      within(dialog).getByRole("button", { name: t("Consulter les épisodes") }),
    );
    await waitFor(() => expect(within(dialog).getByText(/Fixture feed unavailable/)).toBeVisible());
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    await userEvent.keyboard("{Escape}");
    expect(within(document.body).queryByRole("dialog")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: t("Ouvrir un flux") }));
    const reopened = within(document.body).getByRole("dialog");
    expect(within(reopened).queryByText(/Fixture feed unavailable/)).toBeNull();
    await userEvent.keyboard("{Escape}");
    canvasElement.dataset.podcastsChecked = "passed";
  },
};

export const MetadataRefreshKeepsPage: Story = {
  render: () => {
    const [items, setItems] = createSignal(shows);
    return (
      <div class="podcasts-page">
        <PodcastGallery items={items()} onSelect={() => {}} />
        <button
          onClick={() =>
            setItems((rows) => rows.map((row) => ({ ...row, author: "Updated metadata" })))
          }
        >
          Refresh metadata
        </button>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Suivant") }));
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(2);
    await userEvent.click(c.getByRole("button", { name: "Refresh metadata" }));
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(2);
    expect(c.getByText(shows[12]!.title, { exact: true })).toBeVisible();
    canvasElement.dataset.podcastsChecked = "passed";
  },
};

export const DirectFeedPreview: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Ouvrir un flux") }));
    const dialog = within(document.body).getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox"), shows[2]!.url);
    await userEvent.click(
      within(dialog).getByRole("button", { name: t("Consulter les épisodes") }),
    );
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    expect(c.getByRole("region", { name: t("Aperçu du podcast") })).toBeVisible();
    expect(c.queryByRole("region", { name: t("Découvrir des podcasts") })).toBeNull();
    expect(c.getByLabelText("Reads")).toHaveTextContent("1");
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", "Dans le studio") }));
    expect(c.getByLabelText("Plays")).toHaveTextContent("1");
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    canvasElement.dataset.podcastsChecked = "passed";
  },
};
