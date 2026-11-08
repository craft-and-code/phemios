import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import { musicEntityLink, type GroupKind, type MusicGroup } from "../library/music-entity";
import { Pagination } from "./Pagination";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** Independent bounded groups retain their visible rows while another page loads. */
export function MusicGroupPage(props: {
  group: MusicGroup;
  title: string;
  read?: ((kind: GroupKind, offset: number, revision?: string) => Promise<MusicGroup>) | undefined;
}) {
  const [page, setPage] = createSignal(props.group),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true,
    sequence = 0;
  createEffect(() => {
    setPage(props.group);
    sequence++;
    setBusy(false);
    setError("");
  });
  onCleanup(() => {
    alive = false;
    sequence++;
  });
  async function load(offset: number, refresh = false) {
    if (!props.read || busy()) return;
    const held = page(),
      ticket = ++sequence;
    setBusy(true);
    setError("");
    try {
      const reply = await props.read(held.kind, offset, refresh ? undefined : held.revision);
      if (alive && sequence === ticket) setPage(reply);
    } catch (failure) {
      if (alive && sequence === ticket) setError(String(failure));
    } finally {
      if (alive && sequence === ticket) setBusy(false);
    }
  }
  return (
    <details class="catalogue-relation" open>
      <summary>
        {props.title} <small>({page().total})</small>
      </summary>
      <ul>
        <For each={page().items}>
          {(item) => (
            <li>
              <a href={musicEntityLink(item.reference)}>{item.title || item.reference}</a>
              <Show when={item.detail}>
                <small>{item.detail}</small>
              </Show>
            </li>
          )}
        </For>
      </ul>
      <Show when={page().total > 100 || (page().offset ?? 0) > 0}>
        <Show
          when={page().revision && props.read}
          fallback={
            <small>
              {t("{0} sur {1} affichés", page().items.length, page().total)} ·{" "}
              {t("Mettez à jour Aède pour parcourir toute la liste.")}
            </small>
          }
        >
          <Pagination
            offset={page().offset ?? 0}
            size={100}
            total={page().total}
            count={page().items.length}
            busy={busy()}
            onOffset={(offset) => void load(offset)}
          />
        </Show>
      </Show>
      <Feedback error persistent message={error()} />
      <Show when={error()}>
        <button type="button" disabled={busy()} onClick={() => void load(0, true)}>
          {t("Recharger la première page")}
        </button>
      </Show>
    </details>
  );
}
