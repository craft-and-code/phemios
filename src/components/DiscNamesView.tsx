import { For, Show } from "solid-js";
import { t } from "../i18n";
import type { DiscNames } from "../library/disc-names";
import { ActionButton } from "./ActionButton";

/** Names entered beside a disc. The placeholders show what the disc itself says. */
export function DiscNamesView(props: {
  names: DiscNames;
  /** The tracks are the chapters of a film instead of a disc's. */
  film?: boolean;
  busy: boolean;
  changed: boolean;
  tooLong: boolean;
  yearInvalid: boolean;
  onChange: (names: DiscNames) => void;
  onSave: () => void;
}) {
  const severalDiscs = () => new Set(props.names.tracks.map((track) => track.disc)).size > 1;
  const position = (disc: number | null, number: number | null) =>
    [severalDiscs() ? disc : null, number].filter((part) => part !== null).join(" · ");
  const rename = (at: number, title: string) =>
    props.onChange({
      ...props.names,
      tracks: props.names.tracks.map((track, index) =>
        index === at ? { ...track, title } : track,
      ),
    });
  return (
    <form
      class="library-tools disc-names"
      aria-label={props.film ? t("Nommer les chapitres") : t("Nommer les pistes du disque")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.busy && props.changed && !props.tooLong && !props.yearInvalid) props.onSave();
      }}
    >
      <p class="muted">
        {props.film
          ? t(
              "Ces noms sont enregistrés dans Aède, jamais dans le film. Laissez un champ vide pour garder le nom lu dans le film.",
            )
          : t(
              "Ces noms sont enregistrés dans Aède, jamais sur le disque. Laissez un champ vide pour garder le nom lu sur le disque.",
            )}
      </p>
      <div class="library-tools-form">
        <label>
          {t("Album")}
          <input
            autocomplete="off"
            disabled={props.busy}
            placeholder={props.names.album ? "" : props.names.shown}
            value={props.names.album}
            onInput={(event) =>
              props.onChange({ ...props.names, album: event.currentTarget.value })
            }
          />
        </label>
        <label>
          {t("Artiste")}
          <input
            autocomplete="off"
            disabled={props.busy}
            value={props.names.artist}
            onInput={(event) =>
              props.onChange({ ...props.names, artist: event.currentTarget.value })
            }
          />
        </label>
        <label>
          {t("Année")}
          <input
            autocomplete="off"
            inputmode="numeric"
            aria-invalid={props.yearInvalid}
            disabled={props.busy}
            value={props.names.year}
            onInput={(event) => props.onChange({ ...props.names, year: event.currentTarget.value })}
          />
        </label>
      </div>
      <ol class="disc-names-tracks">
        <For each={props.names.tracks.map((track) => track.reference)}>
          {(_, index) => {
            const track = () => props.names.tracks[index()]!;
            return (
              <li>
                <label>
                  <span class="muted">{position(track().disc, track().number)}</span>
                  <input
                    autocomplete="off"
                    aria-label={t("Titre de la piste {0}", position(track().disc, track().number))}
                    disabled={props.busy}
                    placeholder={track().title ? "" : track().shown}
                    value={track().title}
                    onInput={(event) => rename(index(), event.currentTarget.value)}
                  />
                </label>
              </li>
            );
          }}
        </For>
      </ol>
      <Show when={props.tooLong}>
        <p role="alert">{t("Un nom est trop long.")}</p>
      </Show>
      <Show when={props.yearInvalid}>
        <p role="alert">{t("Saisissez une année à quatre chiffres.")}</p>
      </Show>
      <div class="library-tools-actions">
        <ActionButton
          type="submit"
          busy={props.busy}
          disabled={props.busy || !props.changed || props.tooLong || props.yearInvalid}
        >
          {t("Enregistrer et scanner")}
        </ActionButton>
      </div>
    </form>
  );
}
