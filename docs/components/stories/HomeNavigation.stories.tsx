import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { HomeDashboardView } from "../../../src/components/HomeDashboardView";
import { Icon } from "../../../src/components/Icon";
import { openHomeMedia } from "../../../src/home/media-navigation";
import { browserNavigationHost, createNavigation } from "../../../src/navigation/history";
import { emptyHomeData } from "../../../src/home/projection";
import { navigationTestHost } from "../../../src/navigation/history-test-host";
import { homeData, homeLayout } from "../fixtures/home-dashboard";

export default { title: "Home/Navigation" } satisfies Meta;

/** Real Home widget actions and navigation, with isolated history and no account or playback. */
export const DetailReturn: StoryObj = {
  render: () => {
    const { host } = navigationTestHost("#/home");
    const navigation = createNavigation(host, () => "Accueil");
    return (
      <section>
        <Show when={navigation.backLink()}>
          {(back) => (
            <a
              class="back"
              href={back().href}
              aria-label={`Retour à ${back().label}`}
              onClick={(event) => {
                event.preventDefault();
                navigation.goBack();
              }}
            >
              <Icon name="back" /> {back().label}
            </a>
          )}
        </Show>
        <Show when={navigation.route().kind === "section"} fallback={<h1>Fiche ouverte</h1>}>
          <HomeDashboardView
            identity="fictional-owner"
            profile={{ name: "Camille", subtitle: "Votre bibliothèque personnelle" }}
            layout={[
              { id: "topArtists", visible: true },
              { id: "topAlbums", visible: true },
              { id: "topTracks", visible: true },
            ]}
            limits={{ albums: 5, tracks: 5, artists: 5 }}
            data={homeData}
            onLayoutChange={() => {}}
            onLimitsChange={() => {}}
            onOpen={(item) => openHomeMedia(item, "server", navigation.navigate)}
            onAvatarFile={() => {}}
            onAvatarUrl={() => true}
            onAvatarInstrument={() => true}
            onAvatarClear={() => true}
            onWeatherConfigure={() => {}}
          />
        </Show>
        <output class="component-readout" aria-label="Current route">
          {navigation.route().kind}
        </output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [name, destination] of [
      ["Artiste", "artist"],
      ["Album", "album"],
      ["Piste", "track"],
    ]) {
      await userEvent.click(canvas.getByTitle(`Ouvrir ${name} 1`));
      expect(canvas.getByRole("heading", { name: "Fiche ouverte" })).toBeVisible();
      const back = canvas.getByRole("link", { name: "Retour à Accueil" });
      expect(back).toHaveAttribute("href", "#/home");
      expect(canvas.getByLabelText("Current route")).toHaveTextContent(destination!);
      await userEvent.click(back);
      expect(canvas.getByLabelText("Current route")).toHaveTextContent("section");
    }
    canvasElement.dataset.homeNavigationChecked = "passed";
  },
};

/** The production viewport/observers restore a real dashboard after its first statistics read. */
function ReturningHome() {
  let current = { hash: "#/home", state: undefined as unknown };
  const browser = browserNavigationHost();
  const navigation = createNavigation(
    {
      ...browser,
      current: () => current,
      push: (hash, state) => {
        current = { hash, state };
      },
      replace: (state) => {
        current = { ...current, state };
      },
      listen: () => () => {},
    },
    () => "Accueil",
  );
  const [ready, setReady] = createSignal(true);
  const loading = emptyHomeData();
  const home = () => navigation.section() === "home";
  return (
    <section>
      <nav class="settings-actions" aria-label="Navigation de démonstration">
        <button onClick={() => navigation.navigate("#/artists")}>Artistes</button>
        <button
          onClick={() => {
            setReady(false);
            navigation.navigate("#/home");
          }}
        >
          Accueil
        </button>
        <Show when={home() && !ready()}>
          <button onClick={() => setReady(true)}>Publier les statistiques</button>
        </Show>
      </nav>
      <main
        id="content"
        style={{ height: "630px", "max-width": "1100px", overflow: "auto" }}
        data-restoring-scroll={browser.restoring() ? "" : undefined}
      >
        <Show
          when={home()}
          fallback={
            <section class="page" style={{ height: "2000px" }}>
              <h1>Artistes</h1>
            </section>
          }
        >
          <section class="page home-page" data-navigation-loading={!ready() ? "" : undefined}>
            <HomeDashboardView
              identity="fictional-owner"
              profile={{ name: "Camille", subtitle: "Bibliothèque de démonstration" }}
              layout={homeLayout}
              limits={{ albums: 5, tracks: 5, artists: 5 }}
              data={ready() ? homeData : loading}
              clockNow={Date.UTC(2026, 10, 3, 13, 24)}
              onLayoutChange={() => {}}
              onLimitsChange={() => {}}
              onOpen={() => {}}
              onAvatarFile={() => {}}
              onAvatarUrl={() => true}
              onAvatarInstrument={() => true}
              onAvatarClear={() => true}
              onWeatherConfigure={() => {}}
            />
          </section>
        </Show>
      </main>
    </section>
  );
}
export const ScrollReturn: StoryObj = {
  render: () => <ReturningHome />,
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const page = within(canvasElement);
    const viewport = canvasElement.querySelector<HTMLElement>("#content")!;
    const summary = () =>
      canvasElement.querySelector<HTMLElement>('[data-home-widget="personalSummary"]')!;
    viewport.scrollTo({
      top:
        summary().getBoundingClientRect().top -
        viewport.getBoundingClientRect().top +
        viewport.scrollTop,
    });
    await new Promise<number>(requestAnimationFrame);
    const saved = viewport.scrollTop;
    const edge = summary().getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    expect(saved).toBeGreaterThan(400);
    await userEvent.click(page.getByRole("button", { name: "Artistes" }));
    await waitFor(() => expect(viewport.scrollTop).toBe(0));
    viewport.scrollTo({ top: 320 });
    await userEvent.click(page.getByRole("button", { name: "Accueil" }));
    await new Promise<number>(requestAnimationFrame);
    expect(viewport).toHaveAttribute("data-restoring-scroll");
    await userEvent.click(page.getByRole("button", { name: "Publier les statistiques" }));
    await waitFor(() => {
      expect(Math.abs(viewport.scrollTop - saved)).toBeLessThan(1);
      expect(
        Math.abs(
          summary().getBoundingClientRect().top - viewport.getBoundingClientRect().top - edge,
        ),
      ).toBeLessThan(1);
      expect(viewport).not.toHaveAttribute("data-restoring-scroll");
    });
    canvasElement.dataset.homeScrollChecked = "passed";
  },
};
