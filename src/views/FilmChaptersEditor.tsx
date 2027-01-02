import { createMemo, Show } from "solid-js";
import { CatalogueDisclosure } from "../components/CatalogueDisclosure";
import { Feedback } from "../components/Feedback";
import { FilmChaptersView } from "../components/FilmChaptersView";
import "../components/LibraryTools.css";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createFilmChapters } from "../library/film-chapters-control";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { DiscNamesEditor } from "./DiscNamesEditor";

/** List a concert film as one track or by chapter. Absent when no file has chapters. */
export function FilmChaptersEditor(props: { reference: string }) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const owner = library.sessionFor(props.reference);
    return owner?.account.role === "admin" ? { reference: props.reference, owner } : undefined;
  });
  const control = createFilmChapters({
    scope,
    scan: (reference) => {
      const source = referenceSource(reference);
      return library.scans.start(source, (owner) =>
        requestAede("/api/admin/v1/scan", {}, "POST", {}, source, owner),
      );
    },
  });
  const { films, result } = control;
  return (
    <Show when={scope() && (films().length || result().message || control.error())}>
      <CatalogueDisclosure
        class="library-tools-panel"
        open
        heading={<span>{t("Chapitres du film")}</span>}
      >
        <Feedback error persistent message={control.error()} />
        <Feedback
          message={result().message}
          error={result().failed}
          persistent={result().failed}
          onClose={control.clear}
        />
        <Show when={films().length}>
          <FilmChaptersView
            films={films()}
            busy={control.busy()}
            onCheck={control.check}
            onSplit={(film, wanted) => void control.split(film, wanted)}
          />
        </Show>
      </CatalogueDisclosure>
      <Show when={props.reference.startsWith("release:") && films().some((film) => film.listed)}>
        <DiscNamesEditor film reference={props.reference} />
      </Show>
    </Show>
  );
}
