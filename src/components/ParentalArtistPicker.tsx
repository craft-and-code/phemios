import { SearchInput } from "./SearchField";
import { createMemo, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { normalizeName } from "../library/filtering";
import type { Artist, Album } from "../library/types";
import { engineReference, referenceSource, type SourceId } from "../library/sources";
import { matchesQueueMetadata } from "../library/queue-search-text";
import { LibraryPickerRow } from "./LibraryPickerRow";
import { Icon } from "./Icon";
/** The same row as queue search selects group restrictions, with no playback or append dependency. */
export function ParentalArtistPicker(props: {
  artists: readonly Artist[];
  catalogueArtists?: readonly Artist[] | undefined;
  albums: readonly Album[];
  source: SourceId;
  blocked: readonly string[];
  disabled: boolean;
  image: (reference: string) => string | undefined;
  onChange: (references: string[]) => void;
}) {
  const artists = createMemo(() => {
    const principal = new Set(
      props.albums
        .filter((album) => referenceSource(album.reference) === props.source)
        .map((album) => album.artist),
    );
    const canonical = new Set(props.catalogueArtists?.map((artist) => artist.reference));
    return [
      ...new Map(
        [...props.artists, ...(props.catalogueArtists ?? [])].map((artist) => [
          artist.reference,
          artist,
        ]),
      ).values(),
    ]
      .filter(
        (artist) =>
          referenceSource(artist.reference) === props.source &&
          (principal.has(artist.reference) || canonical.has(artist.reference)),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  return (
    <ParentalRestrictionPicker
      kind="artist"
      rows={artists().map((artist) => ({
        reference: engineReference(artist.reference, props.source),
        title: artist.name,
        detail: [artist.genre, artist.country].filter(Boolean).join(" · "),
        searchFields: artist.searchFields ?? [],
        image: () => props.image(artist.reference),
      }))}
      blocked={props.blocked}
      disabled={props.disabled}
      onChange={props.onChange}
    />
  );
}

export function ParentalRestrictionPicker(props: {
  kind: "artist" | "album";
  rows: readonly {
    reference: string;
    title: string;
    detail: string;
    searchFields: readonly string[];
    image: () => string | undefined;
  }[];
  blocked: readonly string[];
  disabled: boolean;
  onChange: (references: string[]) => void;
  onQuery?: ((query: string) => void) | undefined;
  more?: boolean | undefined;
  onMore?: (() => void) | undefined;
  pending?: boolean | undefined;
}) {
  const [query, setQuery] = createSignal(""),
    [visible, setVisible] = createSignal(30);
  const album = () => props.kind === "album";
  const heading = () => (album() ? t("Albums masqués") : t("Groupes masqués"));
  const names = createMemo(() => new Map(props.rows.map((row) => [row.reference, row.title])));
  // Keep previously selected display names when the server moves to a different search window.
  const knownNames = new Map<string, string>();
  const label = (reference: string) =>
    names().get(reference) ?? knownNames.get(reference) ?? reference;
  const rows = createMemo(() => {
    const term = normalizeName(query().trim());
    return props.rows.filter(
      (row) =>
        normalizeName(row.title + " " + row.detail).includes(term) ||
        matchesQueueMetadata(row.searchFields, term),
    );
  });
  const toggle = (reference: string, title: string) => {
    if (props.blocked.includes(reference)) {
      knownNames.delete(reference);
      props.onChange(props.blocked.filter((item) => item !== reference));
    } else {
      knownNames.set(reference, title);
      props.onChange([...props.blocked, reference]);
    }
  };
  return (
    <section class="parental-artist-picker" aria-label={heading()}>
      <h3>{heading()}</h3>
      <div class="parental-blocked">
        <For each={props.blocked}>
          {(reference) => (
            <span class="tag">
              {label(reference)}
              <button
                type="button"
                class="icon-button quiet icon-close"
                aria-label={t("Rendre visible {0}", label(reference))}
                disabled={props.disabled}
                onClick={() => toggle(reference, label(reference))}
              >
                <Icon name="close" />
              </button>
            </span>
          )}
        </For>
        <Show when={!props.blocked.length}>
          <small class="muted">
            {album() ? t("Aucun album masqué.") : t("Aucun groupe masqué.")}
          </small>
        </Show>
      </div>
      <SearchInput
        aria-label={
          album() ? t("Rechercher un album à masquer") : t("Rechercher un groupe à masquer")
        }
        placeholder={album() ? t("Rechercher un album…") : t("Rechercher un groupe…")}
        value={query()}
        disabled={props.disabled}
        onInput={(event) => {
          setQuery(event.currentTarget.value);
          setVisible(30);
          props.onQuery?.(event.currentTarget.value);
        }}
      />
      <div class="parental-picker-results">
        <For each={rows().slice(0, visible())}>
          {(row) => {
            const selected = () => props.blocked.includes(row.reference);
            return (
              <LibraryPickerRow
                title={row.title}
                detail={row.detail}
                image={row.image()}
                icon={album() ? "disc" : "users"}
                action={
                  <button
                    type="button"
                    class="icon-button quiet"
                    aria-pressed={selected()}
                    aria-label={t("Masquer {0}", row.title)}
                    disabled={props.disabled || (!selected() && props.blocked.length >= 256)}
                    onClick={() => toggle(row.reference, row.title)}
                  >
                    <Icon name={selected() ? "check" : "plus"} />
                  </button>
                }
              />
            );
          }}
        </For>
        <Show when={!rows().length && !props.pending}>
          <p class="muted">{t("Aucun résultat dans cette sélection.")}</p>
        </Show>
        <Show when={rows().length > visible() || props.more}>
          <button
            type="button"
            disabled={props.disabled || props.pending}
            onClick={() => {
              if (rows().length <= visible()) props.onMore?.();
              setVisible(visible() + 30);
            }}
          >
            {t("Afficher davantage")}
          </button>
        </Show>
      </div>
    </section>
  );
}
