import { StickyHeader } from "../components/StickyHeader";
import { AccountNotice } from "../components/AccountNotice";
import { ConcertResults } from "../components/ConcertResults";
import { SourceBadge } from "../components/SourceBadge";
import { createMemo, createResource, createSignal, onCleanup, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { configureConcerts, searchConcerts } from "../platform/desktop";
import {
  concertArtists,
  collectConcerts,
  readConcertCache,
  retainConcerts,
  type ConcertCache,
} from "../concerts/directory";
import { createDemandCatalogue } from "../library/demand-catalogue";
import { PageLoader } from "../components/PageLoader";
import { normalizeName } from "../library/filtering";
import { ActionButton } from "../components/ActionButton";
import { Feedback } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
/** Explicit provider lookups keep partial batch progress; offline navigation reads only cached claims. */
export function ConcertsPage(props: { query: string }) {
  const library = useLibrary(),
    [cache, setCache] = createSignal<ConcertCache[]>([]),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [progress, setProgress] = createSignal({ done: 0, total: 0 }),
    [country, setCountry] = createSignal("");
  let disposed = false,
    cancelled = false;
  onCleanup(() => {
    disposed = true;
    cancelled = true;
  });
  try {
    setCache(readConcertCache(localStorage));
  } catch (failure) {
    setError(String(failure));
  }
  const [configured, { refetch: refreshConfig }] = createResource(async () => {
    try {
      return { ...(await configureConcerts()), error: "" };
    } catch (failure) {
      return { ready: false, error: String(failure), used: 0, remaining: 0 };
    }
  });
  const catalogue = createDemandCatalogue(
    "artists",
    () =>
      configured()?.ready || cache().some((row) => row.events.length)
        ? { query: { view: "artists", sort: "name" } }
        : false,
    true,
  );
  const scope = createMemo(() => ({
    local: library.localSession(),
    server: library.serverSession(),
    localSnapshot: library.publicSnapshot("local"),
    remoteSnapshot: library.publicSnapshot("server"),
    visibility: library.parental.viewScope(),
  }));
  const artists = createMemo(() =>
    concertArtists(library.artists(), library.albums(), catalogue.current()?.items),
  );
  const indexed = createMemo(() => new Map(artists().map((row) => [normalizeName(row.name), row])));
  const claims = createMemo(() =>
    cache().flatMap((claim) => {
      const artist = indexed().get(normalizeName(claim.artist));
      return artist ? [{ claim, artist }] : [];
    }),
  );
  const countries = createMemo(() =>
    [
      ...new Map(
        claims().flatMap(({ claim }) =>
          claim.events
            .filter((event) => event.countryCode)
            .map((event) => [event.countryCode!, event.country ?? event.countryCode!] as const),
        ),
      ).entries(),
    ].sort((a, b) => a[1].localeCompare(b[1])),
  );
  const activeCountry = () => (countries().some(([code]) => code === country()) ? country() : "");
  const rows = createMemo(() => {
    const query = normalizeName(props.query);
    const code = activeCountry();
    return claims()
      .flatMap(({ claim, artist }) =>
        claim.events.flatMap((event) => {
          if (code && event.countryCode !== code) return [];
          if (
            query &&
            !normalizeName([artist.name, event.title, event.city, event.venue].join(" ")).includes(
              query,
            )
          )
            return [];
          return [{ event, claim, artist }];
        }),
      )
      .sort(
        (a, b) =>
          (a.event.date ?? "9999").localeCompare(b.event.date ?? "9999") ||
          a.artist.name.localeCompare(b.artist.name),
      );
  });
  async function refresh() {
    if (busy()) {
      cancelled = true;
      return;
    }
    if (!configured()?.ready || configured()?.remaining === 0) return;
    setBusy(true);
    setError("");
    cancelled = false;
    const targets = artists();
    const heldScope = scope();
    const current = () => !disposed && !cancelled && scope() === heldScope;
    setProgress({ done: 0, total: targets.length });
    const failures: string[] = [];
    try {
      for (const artist of targets) {
        if (!current()) break;
        try {
          const result = await collectConcerts(artist.name, current, searchConcerts);
          if (!result || !current()) break;
          setCache(retainConcerts(localStorage, { ...result, at: Date.now() }));
        } catch (failure) {
          if (!current()) break;
          const message = String(failure);
          if (failures.length < 3) failures.push(`${artist.name} : ${message}`);
          if (/JamBase/.test(message)) break;
        }
        if (current()) setProgress((value) => ({ ...value, done: value.done + 1 }));
      }
    } finally {
      if (!disposed) {
        await refreshConfig();
        if (!disposed) {
          setBusy(false);
          if (!cancelled && scope() === heldScope && failures.length) setError(failures.join("\n"));
        }
      }
    }
  }
  return (
    <section class="page result-page concerts-page">
      <StickyHeader visible={!!library.session() || !!configured()?.ready}>
        <div class="concerts-toolbar">
          <span>
            {t("{0} artistes de votre CDthèque", artists().length)} ·{" "}
            {t("{0} concerts", rows().length)}
          </span>
          <div>
            <a class="metadata-link" href="#/settings/services">
              {t("Configurer JamBase")}
            </a>
            <ActionButton
              icon={busy() ? "stop" : "refresh"}
              disabled={
                !busy() &&
                (configured()?.remaining === 0 ||
                  !configured()?.ready ||
                  !artists().length ||
                  configured.loading ||
                  catalogue.pending() ||
                  !!catalogue.error())
              }
              onClick={() => void refresh()}
            >
              {busy() ? t("Arrêter") : t("Rechercher les concerts")}
            </ActionButton>
          </div>
        </div>
      </StickyHeader>
      <Show when={configured()?.ready}>
        <p class="jambase-budget">
          {t("Budget Phémios : {0} / {1} requêtes utilisées", configured()?.used ?? 0, 1000)}
        </p>
      </Show>
      <AccountNotice />
      <Show when={catalogue.pending()}>
        <PageLoader inline />
      </Show>
      <Feedback error persistent message={catalogue.error()} />
      <Show when={catalogue.error()}>
        <ActionButton
          icon="refresh"
          disabled={catalogue.pending()}
          onClick={() => void catalogue.refetch()}
        >
          {t("Réessayer")}
        </ActionButton>
      </Show>
      <Show when={busy()}>
        <p class="concerts-progress" role="status">
          <span class="spinner" />
          {t("Artistes · {0}/{1}", progress().done, progress().total)}
        </p>
      </Show>
      <Feedback error message={error() || configured()?.error || ""} onClose={() => setError("")} />
      <Show when={countries().length}>
        <div class="choices">
          <button aria-pressed={!activeCountry()} onClick={() => setCountry("")}>
            {t("Tous")}
          </button>
          <For each={countries()}>
            {(row) => (
              <button aria-pressed={activeCountry() === row[0]} onClick={() => setCountry(row[0])}>
                {row[1]}
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={claims().some(({ claim }) => claim.partial)}>
        <p class="notice">
          {t("Résultats partiels : la limite de pagination du fournisseur a été atteinte.")}
        </p>
      </Show>
      <Show
        when={rows().length}
        fallback={
          <EmptyState icon="concerts">
            <Show
              when={configured()?.ready}
              fallback={
                <a class="metadata-link" href="#/settings/services">
                  {t("Renseignez une clé JamBase pour rechercher les concerts.")}
                </a>
              }
            >
              {t("Aucun concert enregistré pour ces artistes.")}
            </Show>
          </EmptyState>
        }
      >
        <ConcertResults
          rows={rows()}
          sourceBadge={(reference) => <SourceBadge reference={reference} />}
        />
      </Show>
    </section>
  );
}
