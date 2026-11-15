import { createResource, createSignal, For, Show } from "solid-js";
import { externalServices, dependencyCredits } from "../library/external-credits";
import { getRuntimeInfo, openExternalLink } from "../platform/desktop";
import { ProductVersions } from "../components/ProductVersions";
import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
const dependencies = (["npm", "cargo"] as const).map((ecosystem) => ({
  ecosystem,
  rows: dependencyCredits.filter((row) => row.ecosystem === ecosystem),
}));

/** Report only the app and its embedded components; account/server connections add no rows. */
export function SettingsAbout() {
  const [runtime] = createResource(async () => {
      try {
        return { info: await getRuntimeInfo(), error: "" };
      } catch (failure) {
        return { info: undefined, error: String(failure) };
      }
    }),
    [error, setError] = createSignal("");
  const open = (url: string) =>
    void openExternalLink(url).catch((failure) => setError(String(failure)));
  return (
    <div class="settings-credits">
      <section class="settings-card">
        <h2>{t("À propos")}</h2>
        <ProductVersions
          rows={[
            {
              name: "Phémios",
              version: runtime()?.info?.version ?? "—",
            },
            {
              name: "Aède",
              version: runtime()?.info?.embedded?.aede ?? "—",
              url: "https://craft-and-code.github.io/aede/",
            },
            {
              name: "FlacCompagnon Core",
              version: runtime()?.info?.embedded?.flaccompagnon ?? "—",
              url: "https://craft-and-code.github.io/FlacCompagnon/",
            },
          ]}
          onOpen={open}
        />
        <Feedback error message={error() || (runtime()?.error ?? "")} />
      </section>
      <section class="settings-card">
        <h2>{t("Services externes")}</h2>
        <ProductVersions
          rows={externalServices.map((row) => ({ ...row, version: "" }))}
          onOpen={open}
        />
      </section>
      <section class="settings-card">
        <h2>{t("Ressources graphiques")}</h2>
        <ProductVersions
          rows={[{ name: "Lucide", version: "SVG · ISC", url: "https://lucide.dev/" }]}
          onOpen={open}
        />
      </section>
      <section class="settings-card">
        <h2>{t("Bibliothèques externes")}</h2>
        <p class="muted">
          {t(
            "Versions verrouillées à la compilation. Les composants Rust peuvent dépendre de la plateforme.",
          )}
        </p>
        <For each={dependencies}>
          {({ ecosystem, rows }) => {
            // Creating the dependency links on first open keeps hundreds of hidden rows off the initial render.
            const [opened, setOpened] = createSignal(false);
            return (
              <details
                onToggle={(event) => {
                  if (event.currentTarget.open) setOpened(true);
                }}
              >
                <summary>
                  {ecosystem === "npm" ? "JavaScript / TypeScript" : "Rust"} · {rows.length}
                </summary>
                <Show when={opened()}>
                  <ProductVersions rows={rows} onOpen={open} />
                </Show>
              </details>
            );
          }}
        </For>
      </section>
    </div>
  );
}
