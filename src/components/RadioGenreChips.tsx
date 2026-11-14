import { createEffect, createMemo, createSignal, createUniqueId, onCleanup, Show } from "solid-js";
import { Icon } from "./Icon";
import { ChoiceChips } from "./ChoiceChips";
import { t } from "../i18n";
import type { radioGenres } from "../radio/genres";
/** Compose the shared capsules from the current page's actual styles and station counts. */
export function RadioGenreChips(props: {
  genres: ReturnType<typeof radioGenres>;
  total: number;
  selected: string | undefined;
  onSelect: (genre: string | undefined) => void;
}) {
  const choices = createMemo(() => props.genres.filter((genre) => genre.count > 1));
  const [expanded, setExpanded] = createSignal(false);
  const [overflow, setOverflow] = createSignal(false);
  const [layout, setLayout] = createSignal<{ firstRow: number; full: number; limit: number }>();
  const groupId = createUniqueId();
  const toggleLabel = () => t(expanded() ? "Replier les genres" : "Afficher tous les genres");
  let toggle!: HTMLButtonElement;

  function watchGroup(group: HTMLDivElement) {
    const observer = new ResizeObserver(() => {
      const buttons = Array.from(group.children);
      const gap = parseFloat(getComputedStyle(group).columnGap);
      const widths = buttons.map((button) => button.getBoundingClientRect().width);
      const total = widths.reduce((sum, width) => sum + width, 0) + gap * (buttons.length - 1);
      if (total <= group.getBoundingClientRect().width + 0.5) {
        setOverflow(false);
        setLayout(undefined);
        setExpanded(false);
        return;
      }
      // Reserve the chevron's space before measuring the wrapped rows.
      setOverflow(true);
      const groupBounds = group.getBoundingClientRect();
      const firstHidden = buttons.findIndex(
        (button) => button.getBoundingClientRect().top > groupBounds.top + 0.5,
      );
      const limit = firstHidden < 0 ? buttons.length : firstHidden;
      const firstRow = Math.max(
        toggle.getBoundingClientRect().height,
        ...buttons
          .slice(0, limit)
          .map((button) => button.getBoundingClientRect().bottom - groupBounds.top),
      );
      setLayout({ firstRow, full: groupBounds.height, limit });
    });
    createEffect(() => {
      // A new directory page replaces the buttons in the group.
      choices();
      observer.disconnect();
      observer.observe(group);
      for (const button of group.children) observer.observe(button);
    });
    createEffect(() => {
      choices();
      const limit = expanded() ? Infinity : (layout()?.limit ?? Infinity);
      Array.from(group.children).forEach((button, index) => {
        const hidden = index >= limit;
        button.toggleAttribute("inert", hidden);
        if (hidden) button.setAttribute("aria-hidden", "true");
        else button.removeAttribute("aria-hidden");
      });
    });
    onCleanup(() => observer.disconnect());
  }

  return (
    <Show when={choices().length}>
      <div class="radio-genre-filter">
        <div
          class="radio-genre-disclosure"
          classList={{ "has-overflow": overflow() }}
          style={{
            "--radio-genre-height": layout()
              ? `${expanded() ? layout()!.full : layout()!.firstRow}px`
              : undefined,
          }}
        >
          <button
            ref={(button) => (toggle = button)}
            class="icon-button quiet radio-genre-toggle"
            type="button"
            aria-label={toggleLabel()}
            title={toggleLabel()}
            aria-expanded={expanded()}
            aria-controls={groupId}
            onClick={() => setExpanded(!expanded())}
          >
            <Icon name="chevron-right" />
          </button>
          <ChoiceChips
            groupId={groupId}
            groupRef={watchGroup}
            label={t("Genres des radios")}
            allLabel={`${t("Tous")} · ${props.total}`}
            choices={choices().map((genre) => ({
              id: genre.id,
              label: `${genre.label} · ${genre.count}`,
            }))}
            selected={props.selected ? [props.selected] : []}
            showSingleChoice
            onSelect={(genre) => props.onSelect(genre ?? undefined)}
          />
        </div>
      </div>
    </Show>
  );
}
