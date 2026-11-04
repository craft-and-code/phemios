import { Feedback } from "../components/Feedback";
import { createMemo, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { tagVocabulary } from "../library/tags";
import { suggestionVocabulary } from "../library/tag-preferences";
import { referenceSource, sourceLabel } from "../library/sources";
import { TagVocabularyView } from "../components/TagVocabularyView";

/** Current-owner vocabulary management leaves tags already written on music intact. */
export function SettingsTags() {
  const library = useLibrary(),
    preferences = library.tagPreferences;
  const vocabulary = createMemo(() =>
    tagVocabulary(
      Object.values(library.annotations).filter(
        (row) => row && referenceSource(row.reference) === library.source(),
      ),
    ),
  );
  const identity = createMemo(() => ({ session: library.session(), source: library.source() }));
  const rows = () =>
    suggestionVocabulary(vocabulary(), preferences.entries(), library.session(), library.source());
  return (
    <section class="settings-tags settings-card">
      <Show when={library.origins().length > 1}>
        <div class="choices">
          <For each={library.origins()}>
            {(source) => (
              <button
                aria-pressed={library.source() === source}
                onClick={() => library.chooseSource(source)}
              >
                {sourceLabel(source)}
              </button>
            )}
          </For>
        </div>
      </Show>
      <h2>{t("Étiquettes proposées")}</h2>
      <p class="muted">
        {t(
          "Supprimer une étiquette la retire du vocabulaire et de l’autocomplétion. Les annotations existantes sont conservées. Une nouvelle saisie de l’étiquette la réintroduit.",
        )}
      </p>
      <Feedback error message={preferences.error()} />
      <Show when={!library.session()}>
        <p class="notice">{t("Connectez-vous pour accéder aux données de votre compte.")}</p>
      </Show>
      <TagVocabularyView
        tags={rows()}
        identity={identity()}
        disabled={!library.session()}
        onOrder={(tags) => {
          const session = library.session();
          if (session) preferences.order(session, tags, library.source());
        }}
        onExclude={(tag) => {
          const session = library.session();
          if (session) preferences.update(session, tag, true, library.source());
        }}
      />
    </section>
  );
}
