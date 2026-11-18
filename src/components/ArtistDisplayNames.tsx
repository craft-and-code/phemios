import { createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { parseArtistDisplay, type ArtistDisplay } from "../library/catalogue-evidence";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { Feedback } from "./Feedback";
import { Button } from "../../packages/ui";
import { ArtistDisplayNamesForm } from "./ArtistDisplayNamesForm";
import { CatalogueDisclosure } from "./CatalogueDisclosure";

export function ArtistDisplayNames(props: {
  reference: string;
  value: ArtistDisplay;
  editable: boolean;
  onSaved: () => void;
}) {
  const library = useLibrary();
  const owner = () => library.sessionFor(props.reference);
  const writable = () => props.editable && owner()?.account.role === "admin" && !library.demo;
  const [sort, setSort] = createSignal("");
  const [aliases, setAliases] = createSignal("");
  const [editing, setEditing] = createSignal(false);
  const [original, setOriginal] = createSignal<ArtistDisplay>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  function edit() {
    setOriginal(props.value);
    setSort(props.value.sort_name);
    setAliases(props.value.aliases.join("\n"));
    setError("");
    setEditing(true);
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    const reference = props.reference,
      session = owner(),
      source = referenceSource(reference);
    const current = () => alive && reference === props.reference && session === owner();
    const expected = original();
    if (!session || !expected || !writable() || busy() || !sort().trim()) return;
    setBusy(true);
    setError("");
    try {
      parseArtistDisplay(
        await requestAede(
          "/api/admin/v1/artist-display",
          {},
          "PUT",
          {
            reference,
            expected,
            value: {
              sort_name: sort(),
              aliases: aliases()
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean),
            },
          },
          source,
          session,
        ),
      );
      if (!current()) return;
      setEditing(false);
      props.onSaved();
      await library.sync(source);
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <Show when={writable() || props.value.sort_name || props.value.aliases.length}>
      <CatalogueDisclosure class="catalogue-evidence" heading={t("Noms de l’artiste")}>
        <Show
          when={editing()}
          fallback={
            <>
              <dl class="file-tags">
                <Show when={props.value.sort_name}>
                  <div>
                    <dt>{t("Nom de tri")}</dt>
                    <dd>{props.value.sort_name}</dd>
                  </div>
                </Show>
                <Show when={props.value.aliases.length}>
                  <div>
                    <dt>{t("Alias")}</dt>
                    <dd>{props.value.aliases.join(" · ")}</dd>
                  </div>
                </Show>
              </dl>
              <Show when={writable()}>
                <Button onClick={edit}>{t("Modifier les noms")}</Button>
              </Show>
            </>
          }
        >
          <ArtistDisplayNamesForm
            sort={sort()}
            aliases={aliases()}
            busy={busy()}
            onSort={setSort}
            onAliases={setAliases}
            onSave={(event) => void save(event)}
            onCancel={() => setEditing(false)}
          />
        </Show>
        <Feedback error persistent message={error()} />
      </CatalogueDisclosure>
    </Show>
  );
}
