import { createEffect, createSignal, onCleanup, Show, untrack } from "solid-js";
import { t } from "../i18n";

/** A visible tail requests at most one batch. Failed reads require a clean explicit retry. */
export function CatalogueTail(props: {
  busy: boolean;
  prefetch?: boolean;
  rendered?: number;
  error?: string | undefined;
  onMore: () => void;
  onRetry: () => void;
}) {
  const [tail, setTail] = createSignal<HTMLDivElement>();
  const observable = typeof IntersectionObserver === "function";
  createEffect(() => {
    const node = tail();
    void props.rendered;
    if (!node || props.busy || props.error) return;
    if (props.prefetch) {
      untrack(props.onMore);
      return;
    }
    if (!observable) return;
    const root = node.closest<HTMLElement>("[data-navigation-scroll], main");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || props.busy || props.error) return;
        observer.disconnect();
        props.onMore();
      },
      { root, rootMargin: `0px 0px ${Math.max(320, root?.clientHeight ?? 0)}px` },
    );
    observer.observe(node);
    onCleanup(() => observer.disconnect());
  });
  return (
    <div ref={setTail} style={{ "min-block-size": "1px" }}>
      <Show when={props.busy && !props.prefetch}>
        <small role="status">{t("Chargement…")}</small>
      </Show>
      <Show when={!props.busy && (props.error || !observable)}>
        <button
          type="button"
          class="action-button"
          onClick={() => (props.error ? props.onRetry() : props.onMore())}
        >
          {props.error ? t("Réessayer") : t("Charger la suite")}
        </button>
      </Show>
    </div>
  );
}
