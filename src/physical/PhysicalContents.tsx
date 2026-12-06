import { Feedback } from "../components/Feedback";
import { For, Show, createSignal, createEffect, onCleanup } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { PhysicalField } from "./PhysicalFields";
import { parsePhysicalPage, parsePhysicalRecord, formats, type PhysicalRecord } from "./model";
import type { PhysicalCollectionModel } from "./controller";
import { t } from "../i18n";
/** Pick actual account-owned containers; storage IDs are never a required user entry field. */
export function PhysicalContents(props: {
  row: PhysicalRecord;
  parent: string | null;
  onParent: (id: string | null) => void;
  model: PhysicalCollectionModel;
  dirty: boolean;
}) {
  const [query, setQuery] = createSignal(""),
    [parents, setParents] = createSignal<PhysicalRecord[]>([]),
    [parentTitle, setParentTitle] = createSignal(""),
    [children, setChildren] = createSignal<PhysicalRecord[]>([]),
    [total, setTotal] = createSignal(0),
    [offset, setOffset] = createSignal(0),
    [error, setError] = createSignal(""),
    [loading, setLoading] = createSignal(false);
  let alive = true,
    parentTicket = 0,
    childTicket = 0;
  onCleanup(() => {
    alive = false;
    parentTicket++;
    childTicket++;
  });
  createEffect(() => {
    const id = props.parent,
      ticket = ++parentTicket;
    setParentTitle("");
    if (id)
      void props.model
        .api("/api/me/v1/physical-items", { id })
        .then((raw) => {
          if (alive && ticket === parentTicket)
            setParentTitle(parsePhysicalRecord((raw as { item: unknown }).item).item.title);
        })
        .catch(() => {
          if (alive && ticket === parentTicket) setParentTitle(t("Contenant indisponible"));
        });
  });
  createEffect(() => {
    const id = props.row.id,
      start = offset(),
      ticket = ++childTicket;
    if (!props.row.revision) return;
    void props.model
      .api("/api/me/v1/physical-items", { parent: id, offset: String(start), limit: "40" })
      .then((raw) => {
        if (alive && ticket === childTicket) {
          const p = parsePhysicalPage(raw);
          setChildren(p.items);
          setTotal(p.total);
        }
      })
      .catch((e) => {
        if (alive && ticket === childTicket) setError(String(e));
      });
  });
  async function search() {
    setLoading(true);
    setError("");
    try {
      const result = await props.model.api("/api/me/v1/physical-items", {
        q: query(),
        format: "boxset",
        limit: "100",
      });
      if (alive) setParents(parsePhysicalPage(result).items.filter((r) => r.id !== props.row.id));
    } catch (e) {
      if (alive) setError(String(e));
    } finally {
      if (alive) setLoading(false);
    }
  }
  return (
    <>
      <p>
        {t("Contenant")} : {props.parent ? parentTitle() || t("Chargement…") : t("Aucun")}
      </p>
      <div class="physical-inline">
        <PhysicalField
          label="Rechercher un coffret contenant"
          name="parent-search"
          value={query()}
          onInput={setQuery}
        />
        <Button busy={loading()} onClick={() => void search()}>
          {t("Rechercher")}
        </Button>
        <Show when={props.parent}>
          <Button onClick={() => props.onParent(null)}>{t("Détacher du coffret")}</Button>
        </Show>
      </div>
      <ul class="physical-link-results">
        <For each={parents()}>
          {(row) => (
            <li>
              <Button
                onClick={() => {
                  props.onParent(row.id);
                  setParents([]);
                }}
              >
                {row.item.artist} — {row.item.title}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <Show when={error()}>
        <Feedback error message={error()} />
      </Show>
      <Show when={props.row.revision > 0}>
        <h4>
          {t("Objets contenus")} · {total()}
        </h4>
        <ul class="physical-link-results">
          <For each={children()}>
            {(row) => (
              <li>
                <Button
                  disabled={props.dirty || props.model.busy()}
                  onClick={() => void props.model.open(row)}
                >
                  {t(formats[row.item.format])} · {row.item.title}{" "}
                  <Show when={row.loans.some((l) => l.returned === null)}> · {t("Prêté")}</Show>
                </Button>
              </li>
            )}
          </For>
        </ul>
        <div class="physical-inline">
          <Show when={offset() > 0}>
            <Button onClick={() => setOffset(Math.max(0, offset() - 40))}>{t("Précédent")}</Button>
          </Show>
          <Show when={offset() + 40 < total()}>
            <Button onClick={() => setOffset(offset() + 40)}>{t("Suivant")}</Button>
          </Show>
          <Button
            disabled={props.dirty || !props.model.canWrite || props.model.busy()}
            onClick={() =>
              props.model.add("", { parent: props.row.id, artist: props.row.item.artist })
            }
          >
            {t("Ajouter un objet dans ce coffret")}
          </Button>
        </div>
      </Show>
    </>
  );
}
