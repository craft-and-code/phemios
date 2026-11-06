import { createMemo, For, Show } from "solid-js";
import { t } from "../i18n";
import { coverageLabels, parseAlbumCreditCoverage } from "../library/album-credit-coverage";
import { Feedback } from "./Feedback";
import "./CatalogueRelations.css";

/** Summarize retained lookups without requiring one detail request per track. */
export function AlbumCreditCoverage(props: { reference: string; detail: unknown }) {
  const parsed = createMemo(() => {
    try {
      const coverage = parseAlbumCreditCoverage(props.detail, props.reference);
      return {
        coverage:
          coverage &&
          (coverage.total > 0 ||
            coverage.manual > 0 ||
            coverage.status === "credited" ||
            coverage.status === "empty")
            ? coverage
            : undefined,
      };
    } catch (failure) {
      return {
        error:
          failure instanceof Error ? failure.message : t("Couverture des crédits Aède invalide."),
      };
    }
  });
  return (
    <>
      <Feedback error persistent message={parsed().error ?? ""} />
      <Show when={parsed().coverage}>
        {(coverage) => (
          <details class="catalogue-relation">
            <summary>
              {t("Couverture des crédits")}
              <Show when={coverage().total > 0}>
                {" · "}
                {t("{0} sur {1} avec crédits", coverage().credited, coverage().total)}
              </Show>
            </summary>
            <Show when={coverage().total > 0}>
              <p>{t("Enregistrements distincts")}</p>
              <ul>
                <For each={coverage().statuses.filter((row) => row.count > 0)}>
                  {(row) => (
                    <li>
                      {t(coverageLabels[row.key])} · {row.count}
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <p>
              {t("Édition")} · {t(coverageLabels[coverage().status])}
            </p>
            <Show when={coverage().manual}>
              <small>{t("Crédits d’édition ajoutés manuellement : {0}", coverage().manual)}</small>
            </Show>
          </details>
        )}
      </Show>
    </>
  );
}
