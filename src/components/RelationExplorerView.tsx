import { createMemo, For, Show, type JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import { t } from "../i18n";
import {
  groupRelationEdges,
  relationDetailLink,
  relationKind,
  relationReason,
  relationsLink,
  type RelationBrowser,
  type RelationEdge,
  type RelationTarget,
} from "../library/relation-browser";
import "./CatalogueRelations.css";
import "./RelationExplorerView.css";
import "../../packages/ui/Button.css";

const mapSlots = [
  [1, 1],
  [3, 1],
  [1, 2],
  [3, 2],
  [1, 3],
  [3, 3],
] as const;

export function RelationExplorerView(props: {
  entity: RelationBrowser;
  trail: readonly RelationTarget[];
  mode: "summary" | "map";
  onMode: (mode: "summary" | "map") => void;
  onSelect: (reference: string) => void;
  annotations?: JSX.Element;
}) {
  const groups = createMemo(() => groupRelationEdges(props.entity.items));
  const neighbours = createMemo(() => {
    const seen = new Set([props.entity.reference]);
    const result: RelationEdge[] = [];
    // Give each kind of link a chance before filling the remaining places.
    const candidates = [
      ...groups().flatMap(([, edges]) => edges.slice(0, 1)),
      ...props.entity.items,
    ];
    for (const edge of candidates) {
      if (seen.has(edge.reference)) continue;
      seen.add(edge.reference);
      result.push(edge);
      if (result.length === mapSlots.length) break;
    }
    return result;
  });
  const shortMap = () => neighbours().length <= 2;
  const slots = () =>
    shortMap()
      ? ([mapSlots[0], mapSlots[1]] as const)
      : neighbours().length <= 4
        ? ([mapSlots[0], mapSlots[1], mapSlots[4], mapSlots[5]] as const)
        : mapSlots;
  const explore = (target: RelationTarget, event: MouseEvent) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    props.onSelect(target.reference);
  };
  return (
    <div class="relation-explorer">
      <nav class="relation-trail" aria-label={t("Parcours dans Relations")}>
        <a href="#/relations">{t("Relations")}</a>
        <For each={props.trail.filter((node) => node.reference !== props.entity.reference)}>
          {(node) => (
            <a href={relationsLink(node.reference)} onClick={(event) => explore(node, event)}>
              {node.title}
            </a>
          )}
        </For>
        <span aria-current="page">{props.entity.title}</span>
      </nav>
      <header class="relation-explorer-header">
        <div>
          <p class="eyebrow">{relationKind(props.entity.reference)}</p>
          <h1>{props.entity.title}</h1>
          <a class="phemios-button" href={relationDetailLink(props.entity.reference)}>
            <span>{t("Ouvrir la fiche")}</span>
          </a>
        </div>
        <div class="choices" role="group" aria-label={t("Présentation des relations")}>
          <button
            type="button"
            aria-pressed={props.mode === "summary"}
            onClick={() => props.onMode("summary")}
          >
            {t("Synthèse")}
          </button>
          <button
            type="button"
            aria-pressed={props.mode === "map"}
            onClick={() => props.onMode("map")}
          >
            {t("Carte")}
          </button>
        </div>
      </header>
      {props.annotations}
      <Show when={props.mode === "map" && neighbours().length}>
        <section
          class="relation-map"
          classList={{ "relation-map-short": shortMap() }}
          aria-label={t("Carte des relations")}
        >
          <svg aria-hidden="true" class="relation-map-lines">
            <For each={slots().slice(0, neighbours().length)}>
              {([column, row]) => (
                <line
                  x1="50%"
                  y1="50%"
                  x2={column === 1 ? "16.67%" : "83.33%"}
                  y2={shortMap() ? "50%" : `${((row - 0.5) / 3) * 100}%`}
                />
              )}
            </For>
          </svg>
          <div class="relation-map-focus">
            <small>{relationKind(props.entity.reference)}</small>
            <strong>{props.entity.title}</strong>
          </div>
          <For each={neighbours()}>
            {(edge, index) => {
              const slot = () => slots()[index()]!;
              return (
                <a
                  class="relation-map-neighbour"
                  style={{ "--map-column": slot()[0], "--map-row": slot()[1] }}
                  href={relationsLink(edge.reference)}
                  onClick={(event) => explore(edge, event)}
                >
                  <small>{relationKind(edge.reference)}</small>
                  <strong>{edge.title}</strong>
                  <small>
                    {[relationReason(edge.reason), edge.detail].filter(Boolean).join(" · ")}
                  </small>
                </a>
              );
            }}
          </For>
        </section>
      </Show>
      <Show when={!props.entity.items.length}>
        <p class="notice">{t("Aucun lien connu pour cette fiche dans cette bibliothèque.")}</p>
      </Show>
      <Dynamic
        component={props.mode === "map" && neighbours().length ? "details" : "div"}
        class="relation-explorer-sources"
      >
        <Show when={props.mode === "map" && neighbours().length}>
          <summary>{t("Relations et sources")}</summary>
        </Show>
        <div class="relation-explorer-groups">
          <For each={groups()}>
            {([reason, edges]) => (
              <section class="catalogue-relation">
                <h2>{relationReason(reason)}</h2>
                <ul>
                  <For each={edges}>
                    {(edge) => (
                      <li>
                        <a
                          href={relationsLink(edge.reference)}
                          onClick={(event) => explore(edge, event)}
                        >
                          {edge.title}
                        </a>
                        <small>
                          {[
                            relationKind(edge.reference),
                            edge.detail,
                            edge.source === "tags"
                              ? t("Crédits des fichiers")
                              : edge.source === "musicbrainz"
                                ? "MusicBrainz"
                                : edge.source,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                        <Show when={edge.evidence.length}>
                          <div class="relation-proof">
                            <small>{t("Liens vérifiables")}</small>
                            <For each={edge.evidence}>
                              {(proof) => (
                                <a
                                  href={relationsLink(proof.reference)}
                                  onClick={(event) => explore(proof, event)}
                                >
                                  {proof.title}
                                  <Show when={proof.detail}> · {proof.detail}</Show>
                                </a>
                              )}
                            </For>
                          </div>
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
              </section>
            )}
          </For>
        </div>
      </Dynamic>
      <Show when={props.entity.truncated}>
        <p class="muted">
          {t(
            "Aperçu des relations. Ouvrez la fiche pour consulter les listes complètes disponibles.",
          )}
        </p>
      </Show>
    </div>
  );
}
