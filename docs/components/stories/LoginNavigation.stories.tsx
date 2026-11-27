import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { ViewSessionProvider, useViewSession } from "../../../src/navigation/ViewSession";
import { createLoginViews } from "../../../src/navigation/view-session";
import { createNavigation } from "../../../src/navigation/history";
import { navigationTestHost } from "../../../src/navigation/history-test-host";
import { diagnosticOwner } from "../../../src/library/diagnostic-read-test-fixtures";
import { HomeDashboardView } from "../../../src/components/HomeDashboardView";
import { homeData } from "../fixtures/home-dashboard";

export default { title: "Accounts/Navigation" } satisfies Meta;
function Demo() {
  const first = diagnosticOwner("local");
  const [owner, setOwner] = createSignal(first);
  const lifetime = createLoginViews(owner);
  const history = navigationTestHost("#/home");
  return (
    <section>
      <nav class="settings-actions" aria-label="Sessions simulées">
        <button onClick={() => setOwner({ ...first })}>Nouvelle connexion</button>
        <button onClick={() => history.host.back()}>Retour navigateur</button>
      </nav>
      <Show when={lifetime()} keyed>
        {(login) => (
          <ViewSessionProvider>
            <Shell fresh={login.fresh} host={history.host} />
          </ViewSessionProvider>
        )}
      </Show>
    </section>
  );
}
function Shell(props: { fresh: boolean; host: ReturnType<typeof navigationTestHost>["host"] }) {
  const navigation = createNavigation(props.host, () => "Catalogue");
  if (props.fresh) navigation.reset();
  const [reverse, setReverse] = useViewSession().control("albumsDateDescending");
  return (
    <section class="page">
      <nav class="settings-actions">
        <button onClick={() => navigation.navigate("#/albums")}>Albums</button>
        <button onClick={() => setReverse(!reverse())}>Inverser l’ordre</button>
      </nav>
      <output aria-label="Ordre des albums">{reverse() ? "Inversé" : "Initial"}</output>
      <Show when={navigation.section() === "home"} fallback={<h1>Albums</h1>}>
        <HomeDashboardView
          identity="fictional-login"
          profile={{ name: "Camille", subtitle: "Bibliothèque de démonstration" }}
          layout={[{ id: "topAlbums", visible: true }]}
          limits={{ albums: 5, tracks: 5, artists: 5 }}
          data={homeData}
          onLayoutChange={() => {}}
          onLimitsChange={() => {}}
          onOpen={() => {}}
          onAvatarFile={() => {}}
          onAvatarUrl={() => true}
          onAvatarInstrument={() => true}
          onAvatarClear={() => true}
          onWeatherConfigure={() => {}}
        />
      </Show>
    </section>
  );
}
export const FreshLogin: StoryObj = {
  render: () => <Demo />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await waitFor(() => expect(page.getByRole("heading", { name: "Accueil" })).toBeVisible());
    await userEvent.click(page.getByRole("button", { name: "Albums" }));
    await userEvent.click(page.getByRole("button", { name: "Inverser l’ordre" }));
    expect(page.getByLabelText("Ordre des albums")).toHaveTextContent("Inversé");
    await userEvent.click(page.getByRole("button", { name: "Nouvelle connexion" }));
    expect(page.getByRole("heading", { name: "Accueil" })).toBeVisible();
    expect(page.getByLabelText("Ordre des albums")).toHaveTextContent("Initial");
    await userEvent.click(page.getByRole("button", { name: "Retour navigateur" }));
    expect(page.getByRole("heading", { name: "Accueil" })).toBeVisible();
    canvasElement.dataset.loginNavigationChecked = "passed";
  },
};
