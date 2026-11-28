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
import { RefreshButton } from "../../../src/components/RefreshButton";
import { createPodcastReader } from "../../../src/podcasts/reader";
import type { Podcast } from "../../../src/podcasts/feed";
import { feed as retainedFeed } from "../../../src/podcasts/test-fixtures";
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
// Public metadata identifiers map to local fixture pixels; no provider image is requested.
const artworkAddress = (id: string) => `https://images.example.org/show-${id}.jpg`;
const displayedArtwork = (address: string | undefined) =>
  shows.find((show) => artworkAddress(show.id) === address)?.artwork;
function Scenario(props: {
  readOnly?: boolean;
  failFeed?: boolean;
  retained?: boolean;
  missingArtwork?: boolean;
}) {
  const [discover, setDiscover] = createSignal(false),
    [feeds, setFeeds] = createSignal<Podcast[]>(
      props.retained
        ? shows.slice(0, 2).map((show) => ({
            ...retainedFeed,
            url: show.url,
            title: show.title,
            author: show.author,
            ...(!props.missingArtwork ? { image: artworkAddress(show.id) } : {}),
          }))
        : [],
    ),
    [selected, select] = createSignal(props.retained ? shows[0]!.url : ""),
    [preview, setPreview] = createSignal<Podcast>(),
    [focused, setFocused] = createSignal(false),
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
      return `<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>${show.title}</title><itunes:image href="${artworkAddress(show.id)}"/><itunes:author>Studio fictif</itunes:author>${["Dans le studio", "L’album qui a tout changé", "La prise parfaite"].map((title, index) => `<item><title>${title}</title><description>Une rencontre pour parler musique et création.</description><itunes:duration>42:10</itunes:duration><pubDate>Wed, 04 Nov 2026 10:00:00 GMT</pubDate><enclosure url="https://example.org/audio-${index}.mp3" type="audio/mpeg"/></item>`).join("")}</channel></rss>`;
    },
    allowed: () => true,
    previewed: (feed) => {
      setPreview(feed);
      setFocused(true);
      setDialog(false);
    },
    saved: (feed) => {
      if (reader.busy() === "refresh") return;
      select(feed.url);
      setPreview(undefined);
      setDiscover(false);
    },
  });
  const cards = createMemo(() =>
    feeds().map((feed) => ({ ...feed, artwork: displayedArtwork(feed.image) })),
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
        focused={focused()}
        onBack={() => {
          reader.cancel();
          setPreview(undefined);
          setFocused(false);
        }}
        busy={!!reader.busy()}
        feeds={cards()}
        selected={preview()?.url ?? selected()}
        onDiscover={(value) => {
          reader.cancel();
          setPreview(undefined);
          setDiscover(value);
          setFocused(false);
        }}
        onSelect={(value) => {
          reader.cancel();
          setPreview(undefined);
          select(value);
          setFocused(true);
          const saved = feeds().find((row) => row.url === value);
          if (saved && !props.readOnly) void reader.load(value, "refresh", saved.image);
        }}
        onOpenFeed={() => setDialog(true)}
        subscriptionActions={
          <Show when={feeds().some((row) => !row.image)}>
            <RefreshButton
              identity="fixture"
              label={t("Récupérer les pochettes manquantes")}
              busy={reader.busy() === "refresh"}
              onCancel={reader.cancel}
              onRefresh={() => reader.refreshAll(feeds().filter((row) => !row.image))}
            />
          </Show>
        }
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
                feed={
                  feed().image
                    ? {
                        ...feed(),
                        image: displayedArtwork(feed().image) ?? feed().image!,
                      }
                    : feed()
                }
                subscribed={feeds().some((r) => r.url === feed().url)}
                canSubscribe={!props.readOnly}
                busy={reader.busy() === "subscribe"}
                onSubscribe={() => void reader.subscribe(feed())}
                onUnsubscribe={() => {
                  setFeeds((rows) => rows.filter((row) => row.url !== feed().url));
                  select(feeds()[0]?.url ?? "");
                  setFocused(false);
                }}
                actions={
                  <Show when={!preview()}>
                    <RefreshButton
                      identity={selected()}
                      label={t("Actualiser les épisodes")}
                      busy={reader.busy() === "refresh"}
                      onCancel={reader.cancel}
                      onRefresh={() => reader.load(feed().url, "refresh", feed().image)}
                    />
                  </Show>
                }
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
    expect(c.queryByRole("region", { name: t("Découvrir des podcasts") })).toBeNull();
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", "Dans le studio") }));
    expect(c.getByLabelText("Plays")).toHaveTextContent("1");
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    const preview = c.getByRole("region", { name: t("Aperçu du podcast") });
    expect(c.getByRole("button", { name: t("Retour aux podcasts") })).toBeVisible();
    expect(canvasElement.querySelector(".podcast-gallery")!.getBoundingClientRect().height).toBe(0);
    for (const node of canvasElement.querySelectorAll(
      ".podcast-directory-grid, .podcast-preview, .podcast-preview-heading",
    ))
      expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
    for (const art of canvasElement.querySelectorAll(".podcast-directory-artwork")) {
      const box = art.getBoundingClientRect();
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    }
    const subscribeBox = within(preview)
      .getByRole("button", { name: t("S’abonner") })
      .getBoundingClientRect();
    await userEvent.click(within(preview).getByRole("button", { name: t("S’abonner") }));
    await waitFor(() => expect(c.getByLabelText("Saves")).toHaveTextContent("1"));
    const unsubscribe = c.getByRole("button", { name: t("Se désabonner") });
    const unsubscribeBox = unsubscribe.getBoundingClientRect();
    expect(Math.abs(unsubscribeBox.left - subscribeBox.left)).toBeLessThan(1);
    expect(Math.abs(unsubscribeBox.top - subscribeBox.top)).toBeLessThan(1);
    expect(unsubscribe.closest(".podcast-preview-text")).not.toBeNull();
    expect(canvasElement.querySelector(".podcast-preview-heading")).not.toBeNull();
    expect(c.getByLabelText("Reads")).toHaveTextContent("1");
    expect(c.getByLabelText("Saves")).toHaveTextContent("1");
    await userEvent.click(c.getByRole("button", { name: t("Retour aux podcasts") }));
    expect(c.getByRole("heading", { name: t("Mes abonnements") })).toBeVisible();
    expect(c.getByRole("button", { name: t("Consulter {0}", shows[0]!.title) })).toBeVisible();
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
    expect(directory.querySelectorAll(".podcast-directory-card")).toHaveLength(14);
    expect(within(directory).queryByRole("button", { name: t("Suivant") })).toBeNull();
    expect(
      within(directory).getByRole("combobox", { name: t("Pays du catalogue podcasts") }),
    ).toHaveTextContent("France");
    expect(c.getByLabelText("Reads")).toHaveTextContent("0");
    expect(within(directory).queryByRole("button", { name: t("Classement populaire") })).toBeNull();
    await userEvent.click(within(directory).getByRole("combobox", { name: t("Tri des podcasts") }));
    await userEvent.click(
      within(document.body).getByRole("option", { name: t("Ordre inverse des résultats") }),
    );
    expect(directory.querySelector(".podcast-directory-choice")).toHaveAttribute(
      "aria-label",
      t("Consulter {0}", shows[13]!.title),
    );
    expect(
      within(directory).getByText(
        t(
          "L’ordre inverse concerne uniquement le classement reçu, pas les podcasts les moins populaires du catalogue.",
        ),
      ),
    ).toBeVisible();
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
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(within(document.body).queryByRole("dialog")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: t("Ouvrir un flux") }));
    const reopened = within(document.body).getByRole("dialog");
    expect(within(reopened).queryByText(/Fixture feed unavailable/)).toBeNull();
    reopened.dispatchEvent(new Event("cancel", { cancelable: true }));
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
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(14);
    await userEvent.click(c.getByRole("button", { name: "Refresh metadata" }));
    expect(canvasElement.querySelectorAll(".podcast-directory-card")).toHaveLength(14);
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

export const Subscriptions: Story = {
  args: { retained: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const gallery = c.getByRole("region", { name: t("Abonnements podcasts") });
    expect(
      [...gallery.querySelectorAll(".podcast-directory-choice strong")].map((el) => el.textContent),
    ).toEqual([shows[1]!.title, shows[0]!.title]);
    expect(gallery.querySelectorAll("img")).toHaveLength(2);
    for (const image of gallery.querySelectorAll("img")) {
      await waitFor(() => expect(image.complete && image.naturalWidth > 0).toBe(true));
      const box = image.getBoundingClientRect();
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    }
    expect(c.queryByRole("region", { name: t("Aperçu du podcast") })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: t("Consulter {0}", shows[1]!.title) }));
    const detail = c.getByRole("region", { name: t("Aperçu du podcast") });
    expect(detail.querySelector(".podcast-preview-heading")).not.toBeNull();
    expect(detail.querySelector("img")).not.toBeNull();
    expect(c.queryByRole("region", { name: t("Abonnements podcasts") })).toBeNull();
    expect(c.getByRole("region", { name: t("Aperçu du podcast") })).toBeVisible();
    await waitFor(() => expect(c.getByLabelText("Reads")).toHaveTextContent("1"));
    await waitFor(() => expect(c.getByLabelText("Saves")).toHaveTextContent("1"));
    expect(c.getByLabelText("Plays")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: t("Retour aux podcasts") }));
    expect(c.getByRole("button", { name: t("Consulter {0}", shows[1]!.title) })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    canvasElement.dataset.podcastsChecked = "passed";
  },
};
export const SubscriptionsNarrow: Story = {
  ...Subscriptions,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const MissingSubscriptionArtwork: Story = {
  args: { retained: true, missingArtwork: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      gallery = c.getByRole("region", { name: t("Abonnements podcasts") });
    expect(gallery.querySelectorAll("img")).toHaveLength(0);
    expect(c.getByLabelText("Reads")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: t("Récupérer les pochettes manquantes") }));
    await waitFor(() => expect(gallery.querySelectorAll("img")).toHaveLength(2));
    for (const image of gallery.querySelectorAll("img"))
      await waitFor(() => expect(image.complete && image.naturalWidth > 0).toBe(true));
    expect(c.getByLabelText("Reads")).toHaveTextContent("2");
    expect(c.getByLabelText("Saves")).toHaveTextContent("2");
    expect(c.getByRole("button", { name: t("Consulter {0}", shows[0]!.title) })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(c.queryByRole("button", { name: t("Récupérer les pochettes manquantes") })).toBeNull();
    canvasElement.dataset.podcastsChecked = "passed";
  },
};

export const ReviewEpisodes: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const pane = canvasElement.querySelector<HTMLElement>("[data-podcast-scroll]")!;
    expect(c.queryByRole("heading", { name: t("Podcasts"), level: 1 })).toBeNull();
    const initialScroll = pane.scrollTop;
    await userEvent.click(c.getByRole("button", { name: t("Découvrir") }));
    await userEvent.click(c.getByRole("button", { name: t("Consulter {0}", shows[0]!.title) }));
    await waitFor(() => expect(c.getByRole("button", { name: t("S’abonner") })).toBeVisible());
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    expect(pane.scrollTop).toBe(initialScroll);
    expect(c.queryByRole("region", { name: t("Découvrir des podcasts") })).toBeNull();
    await waitFor(() => {
      const view = pane.getBoundingClientRect();
      // The new episode pane starts at its own origin; the outer view never scrolls.
      expect(canvasElement.querySelector(".podcast-detail-workspace")!.scrollTop).toBe(0);
      for (const button of [c.getByRole("button", { name: t("S’abonner") })]) {
        const rect = button.getBoundingClientRect();
        expect(rect.top).toBeGreaterThanOrEqual(view.top);
        expect(rect.bottom).toBeLessThanOrEqual(view.bottom);
      }
    });
    expect(c.getByLabelText("Saves")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", "Dans le studio") }));
    expect(c.getByLabelText("Plays")).toHaveTextContent("1");
    expect(pane.scrollTop).toBe(initialScroll);
    await userEvent.click(c.getByRole("button", { name: t("Retour aux podcasts") }));
    expect(c.getByRole("region", { name: t("Découvrir des podcasts") })).toBeVisible();
    canvasElement.dataset.podcastsChecked = "passed";
  },
  decorators: [
    (Story) => (
      <div data-podcast-scroll style={{ height: "560px", "overflow-y": "auto" }}>
        <Story />
      </div>
    ),
  ],
};
export const ReviewEpisodesNarrow: Story = {
  ...ReviewEpisodes,
  decorators: [
    (Story) => (
      <div
        data-podcast-scroll
        style={{ height: "560px", width: "320px", "max-width": "100%", "overflow-y": "auto" }}
      >
        <Story />
      </div>
    ),
  ],
};
