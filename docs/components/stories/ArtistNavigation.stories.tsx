import { createSignal, For, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { browserNavigationHost, createNavigation } from "../../../src/navigation/history";
import { ArtistHero } from "../../../src/components/ArtistHero";
import { ArtistDiscographySection } from "../../../src/components/ArtistDiscographySection";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { PageLoader } from "../../../src/components/PageLoader";

const artist = "#/artist/artist%3Anacre";
/** Real navigation and cover presenters; asynchronous catalogue publication stays fixture-owned. */
function ArtistNavigation() {
  const [loaded, setLoaded] = createSignal(true),
    [favourites, setFavourites] = createSignal<Record<string, boolean>>({});
  const browser = browserNavigationHost();
  const entries = [{ hash: artist, state: undefined as unknown }];
  let index = 0,
    listener = () => {};
  const navigation = createNavigation(
    {
      ...browser,
      current: () => entries[index]!,
      push: (hash, state) => {
        entries.splice(++index);
        entries.push({ hash, state });
      },
      replace: (state) => {
        entries[index]!.state = state;
      },
      back: () => {
        index--;
        setLoaded(false);
        listener();
      },
      listen: (fn) => {
        listener = fn;
        return () => {
          listener = () => {};
        };
      },
    },
    () => "Nacre",
  );
  const isArtist = () => navigation.route().kind === "artist";
  return (
    <section
      onClick={(event) => {
        const link = (event.target as Element).closest("a[href^='#/']");
        if (!link || event.defaultPrevented) return;
        event.preventDefault();
        const href = link.getAttribute("href")!;
        if (href === artist) setLoaded(false);
        navigation.navigate(href);
      }}
    >
      <nav class="settings-actions">
        <button disabled={isArtist()} onClick={navigation.goBack}>
          Retour
        </button>
        <Show when={isArtist() && !loaded()}>
          <button onClick={() => setLoaded(true)}>Afficher la discographie</button>
        </Show>
      </nav>
      <main
        id="content"
        style={{ height: "520px", overflow: "auto", "max-width": "900px" }}
        data-restoring-scroll={browser.restoring() ? "" : undefined}
      >
        <Show when={browser.restoring()}>
          <div class="scroll-restore-loader">
            <PageLoader />
          </div>
        </Show>
        <Show
          when={isArtist()}
          fallback={
            <section class="page">
              <h1>Session</h1>
              <a href={artist}>Nacre</a>
            </section>
          }
        >
          <article class="artist-page" data-discography-loading={!loaded() ? "" : undefined}>
            <ArtistHero>
              <h1>Nacre</h1>
            </ArtistHero>
            <div class="page artist-content">
              <Show when={!loaded()}>
                <PageLoader inline />
              </Show>
              <ArtistDiscographySection
                hasEditions={loaded()}
                count={18}
                missingCount={0}
                canHide={false}
                busy={false}
                onHide={() => {}}
              >
                <div class="album-grid">
                  <For each={loaded() ? Array.from({ length: 18 }, (_, i) => i + 1) : []}>
                    {(number) => {
                      const title = "Session " + number,
                        reference = "release:session-" + number;
                      return (
                        <AlbumCardView
                          href={"#/album/" + encodeURIComponent(reference)}
                          title={title}
                          reference={reference}
                          year={2000 + number}
                          artwork={
                            <div class="artwork" data-palette={number % 6}>
                              <span>{title}</span>
                            </div>
                          }
                          actions={
                            <>
                              <QueueAppendView
                                reference={reference}
                                title={title}
                                class="cover-play play-action cover-queue-append"
                                onAppend={async () => 1}
                              />
                              <CoverPlayView
                                reference={reference}
                                title={title}
                                onPlay={async () => {}}
                              />
                              <CoverFavouriteButton
                                title={title}
                                selected={favourites()[reference] === true}
                                onToggle={(value) => {
                                  setFavourites((rows) => ({ ...rows, [reference]: value }));
                                }}
                              />
                              <ListenLaterButtonView
                                title={title}
                                selected={false}
                                onToggle={async () => {}}
                              />
                            </>
                          }
                        />
                      );
                    }}
                  </For>
                </div>
              </ArtistDiscographySection>
            </div>
          </article>
        </Show>
      </main>
    </section>
  );
}
const meta = { title: "Shell/ArtistNavigation", component: ArtistNavigation } satisfies Meta<
  typeof ArtistNavigation
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AlbumReturn: Story = {
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const canvas = within(canvasElement),
      viewport = canvasElement.querySelector<HTMLElement>("#content")!;
    const card = () =>
      canvasElement.querySelector<HTMLElement>('[data-album-reference="release:session-12"]')!;
    viewport.scrollTo({
      top:
        card().getBoundingClientRect().top -
        viewport.getBoundingClientRect().top +
        viewport.scrollTop -
        8,
    });
    await new Promise<number>(requestAnimationFrame);
    const saved = viewport.scrollTop,
      edge = card().getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    expect(saved).toBeGreaterThan(400);
    const favourite = canvas.getByRole("button", { name: "Ajouter Session 12 aux favoris" });
    favourite.focus({ preventScroll: true });
    expect(getComputedStyle(favourite).opacity).toBe("1");
    const box = favourite.getBoundingClientRect(),
      cover = favourite.closest(".album-cover")!.getBoundingClientRect();
    expect(box.left - cover.left).toBeCloseTo(8, 0);
    expect(cover.bottom - box.bottom).toBeCloseTo(8, 0);
    await userEvent.click(favourite);
    expect(favourite).toHaveAttribute("aria-pressed", "true");
    for (const path of ["link", "back"]) {
      const link = within(card()).getByRole("link", { name: "Session 12 2012" });
      link.focus({ preventScroll: true });
      await userEvent.click(link);
      await waitFor(() => expect(viewport.scrollTop).toBe(0));
      if (path === "link") await userEvent.click(canvas.getByRole("link", { name: "Nacre" }));
      else await userEvent.click(canvas.getByRole("button", { name: "Retour" }));
      await new Promise<number>(requestAnimationFrame);
      expect(viewport).toHaveAttribute("data-restoring-scroll");
      await userEvent.click(canvas.getByRole("button", { name: "Afficher la discographie" }));
      await waitFor(() => {
        expect(viewport.scrollTop).toBeCloseTo(saved, 0);
        expect(
          card().getBoundingClientRect().top - viewport.getBoundingClientRect().top,
        ).toBeCloseTo(edge, 0);
        expect(viewport).not.toHaveAttribute("data-restoring-scroll");
      });
    }
    canvasElement.dataset.artistAlbumReturnChecked = "passed";
  },
};
