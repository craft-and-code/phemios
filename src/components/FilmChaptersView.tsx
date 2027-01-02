import { createSignal, For, Show } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import type { Film } from "../library/film-chapters";
import { ConfirmationDialog } from "./ConfirmationDialog";

/** One switch per film. A change that hides ratings, notes or playlist entries is confirmed first. */
export function FilmChaptersView(props: {
  films: readonly Film[];
  busy: boolean;
  /** The film as Aède knows it now, or nothing when that cannot be confirmed. */
  onCheck: (film: Film) => Promise<Film | undefined>;
  onSplit: (film: Film, split: boolean) => void;
}) {
  const [asked, setAsked] = createSignal<Film>();
  const choose = async (shown: Film) => {
    const film = await props.onCheck(shown);
    if (!film) return;
    // Personal facts describe the present tracks, so they only leave when the listing changes.
    if (film.personal && film.split === film.listed) setAsked(film);
    else props.onSplit(film, !film.split);
  };
  return (
    <section class="library-tools film-chapters" aria-label={t("Chapitres du film")}>
      <p class="muted">
        {t("Chaque chapitre devient une piste. Le fichier n’est jamais modifié.")}
      </p>
      <For each={props.films}>
        {(film) => (
          <div>
            <CheckboxRow
              checked={film.split}
              disabled={props.busy || (!film.chapters && !film.split)}
              onChange={(event) => {
                // The saved choice, not the click, decides what the switch shows.
                event.currentTarget.checked = film.split;
                void choose(film);
              }}
            >
              {props.films.length > 1
                ? t("Diviser « {0} » en chapitres", film.name)
                : t("Diviser en chapitres")}
            </CheckboxRow>
            <p class="muted">
              {film.chapters
                ? t("{0} chapitres, {1} nommés", film.chapters, film.named)
                : t("Les chapitres de ce film sont illisibles pour le moment.")}
              <Show when={film.split !== film.listed}>
                {" · "}
                {t("Ce choix sera appliqué au prochain scan.")}
              </Show>
            </p>
          </div>
        )}
      </For>
      <Show when={asked()} keyed>
        {(film) => (
          <ConfirmationDialog
            title={
              film.split
                ? t("Réunir ce film en une seule piste ?")
                : t("Diviser ce film en chapitres ?")
            }
            description={
              film.split
                ? t(
                    "Des chapitres ont une note, un commentaire ou une place dans une playlist. Ils restent enregistrés, mais ne s’affichent plus tant que le film forme une seule piste. Ils reviennent si vous le divisez de nouveau.",
                  )
                : t(
                    "La longue piste a une note, un commentaire ou une place dans une playlist. Ils restent enregistrés, mais ne s’affichent plus tant que le film est divisé. Ils reviennent quand vous désactivez la division.",
                  )
            }
            confirmLabel={film.split ? t("Réunir le film") : t("Diviser le film")}
            onConfirm={() => {
              setAsked(undefined);
              props.onSplit(film, !film.split);
            }}
            onCancel={() => setAsked(undefined)}
          />
        )}
      </Show>
    </section>
  );
}
