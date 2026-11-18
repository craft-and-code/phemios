import { Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { HomeDashboardView } from "../../../src/components/HomeDashboardView";
import { Icon } from "../../../src/components/Icon";
import { openHomeMedia } from "../../../src/home/media-navigation";
import { createNavigation } from "../../../src/navigation/history";
import { navigationTestHost } from "../../../src/navigation/history-test-host";
import { homeData } from "../fixtures/home-dashboard";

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
      ["Titre", "track"],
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
