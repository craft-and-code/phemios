import { LibraryConnectionPrompt } from "../components/LibraryConnectionPrompt";
import { PageLoader } from "../components/PageLoader";
import { Show, createMemo, createEffect, onCleanup, onMount } from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede, getRuntimeInfo, isNative } from "../platform/desktop";
import { CoverPlay } from "../components/CoverPlay";
import { Feedback } from "../components/Feedback";
import { searchQueue } from "../library/queue-search";
import { referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import { PhysicalCollectionView } from "../physical/PhysicalCollectionView";
import { createPhysicalCollection } from "../physical/controller";
import { t } from "../i18n";
/** Inventory exists without a scanned catalogue and follows one exact personal source/login. */
export function PhysicalCollectionPage() {
  const library = useLibrary();
  const target = createMemo(() => ({
    source: library.source(),
    owner: library.session(),
    scope: library.parental.viewScope(),
  }));
  return (
    <Show
      when={target().owner && target()}
      keyed
      fallback={
        <Show
          when={!library.restoringSessions() && !library.busy()}
          fallback={<PageLoader result />}
        >
          <LibraryConnectionPrompt />
        </Show>
      }
    >
      {(held) => <PhysicalAccount source={held.source} owner={held.owner!} />}
    </Show>
  );
}
function PhysicalAccount(props: { source: SourceId; owner: AccountSession }) {
  const library = useLibrary(),
    source = props.source,
    owner = props.owner;
  let alive = true,
    ready: Promise<void> | undefined;
  onCleanup(() => {
    alive = false;
  });
  const current = () =>
    alive && (source === "local" ? library.localSession() : library.serverSession()) === owner;
  async function admitted() {
    if (!current()) throw Error(t("Le compte a changé ; relancez l’opération."));
    if (!ready)
      ready = (async () => {
        if (
          isNative() &&
          !(await getRuntimeInfo()).capabilities?.includes("physical_collection_bridge_v1")
        )
          throw Error(
            t(
              "Redémarrez Phémios avec la version native à jour pour utiliser la collection physique.",
            ),
          );
        const status = await requestAede<{ capabilities?: string[] }>(
          "/api/v1/status",
          {},
          "GET",
          null,
          source,
          owner,
        );
        if (!status.capabilities?.includes("physical_collection_v1"))
          throw Error(
            t("Mettez à jour puis redémarrez Aède pour utiliser la collection physique."),
          );
      })().catch((error) => {
        ready = undefined;
        throw error;
      });
    await ready;
    if (!current()) throw Error(t("Le compte a changé ; relancez l’opération."));
  }
  const model = createPhysicalCollection(async (path, query = {}, method = "GET", body = null) => {
    await admitted();
    const result = await requestAede(path, query, method, body, source, owner);
    if (!current()) throw Error(t("Le compte a changé ; relancez l’opération."));
    return result;
  }, owner.account.role !== "auditor");
  onMount(() => void model.load());
  createEffect(() => {
    const rows = [...(model.page()?.items ?? []), ...(model.selected() ? [model.selected()!] : [])];
    const refs = [
      ...new Set(
        rows.flatMap((row) => (row.item.digital_reference ? [row.item.digital_reference] : [])),
      ),
    ];
    const release = refs.map((ref) => library.prioritizeVisibleArtwork(ref, ["cover"]));
    onCleanup(() => release.forEach((done) => done()));
  });
  async function search(query: string) {
    await admitted();
    const result = await searchQueue(
      {
        category: "albums",
        query,
        offset: 0,
        owners: [{ source, session: owner, snapshot: library.publicSnapshot(source) }],
        albums: library.albums().filter((a) => referenceSource(a.reference) === source),
        artists: library.artists().filter((a) => referenceSource(a.reference) === source),
      },
      (path, query, origin, session) => requestAede(path, query, "GET", null, origin, session),
      current,
    );
    if (result.errors.length) throw Error(result.errors.join(" · "));
    return result.items;
  }
  return (
    <>
      <Feedback
        persistent
        message={owner.account.role === "auditor" ? t("Collection physique en lecture seule.") : ""}
      />
      <PhysicalCollectionView
        model={model}
        search={search}
        cover={(row) =>
          row.item.digital_reference
            ? library.image(row.item.digital_reference, "cover")
            : undefined
        }
        actions={(row) => (
          <Show when={row.item.digital_reference}>
            {(ref) => <CoverPlay reference={ref()} title={row.item.title} withFavourite />}
          </Show>
        )}
        onPlay={(ref) => library.player.startReference(ref)}
      />
    </>
  );
}
