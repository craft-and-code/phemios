import { releaseCategoryDetail } from "../library/release-types";
import { albumDiscLabel } from "../library/album-format";
import { ScrubRange } from "./ScrubRange";
import { createCoverMotion, coverWindow } from "../visualizer/cover-motion";
import { coverAlphabetScale, type CoverPosition } from "../visualizer/cover-position";
import { createCoverScrub } from "../visualizer/cover-scrub";
import { createCoverCatalog } from "../visualizer/cover-catalog";
import { focusCoverOnMount } from "../visualizer/cover-focus";
import { createCoverKeyboard } from "../visualizer/cover-keyboard";
import {
  createMemo,
  createSignal,
  createEffect,
  on,
  onCleanup,
  For,
  Show,
  type JSX,
} from "solid-js";
import { t } from "../i18n";
import type { Album } from "../library/types";
import { coverOpacity, coverDragTarget } from "../visualizer/cover-flow-policy";
import { EmptyState } from "./EmptyState";
import { PageLoader } from "./PageLoader";
import { albumInitial, alphabetLetters } from "../library/alphabet";
/** A bounded perspective window follows an interruptible fractional viewport, independent of catalog size. */
export interface CoverFlowViewProps {
  albums: readonly Album[];
  position: CoverPosition;
  reverse: boolean;
  complete?: boolean | undefined;
  /** A non-alphabetical view can keep scrubbing in its displayed order. */
  scrubByAlbum?: boolean | undefined;
  years?: boolean | undefined;
  showAlphabet?: boolean;
  alphabetTitle?: ((album: Album) => string) | undefined;
  alphabetInitial?: ((reference: string) => string | undefined) | undefined;
  availableLetters?: readonly string[];
  busy?: boolean;
  onLetter?: (letter: string) => boolean;
  landing?: () => { reference: string } | undefined;
  caption?: ((album: Album) => string) | undefined;
  artwork: (album: Album) => JSX.Element;
  source: (album: Album) => JSX.Element;
  actions: (album: Album) => JSX.Element;
}
export function CoverFlowView(props: CoverFlowViewProps) {
  const [selected, setSelected] = createSignal(""),
    [visualIndex, setVisualIndex] = createSignal(0);
  const motion = createCoverMotion(setVisualIndex);
  const catalog = createCoverCatalog(
    () => props.albums,
    () => props.reverse,
    selected,
  );
  const { index, positions } = catalog;
  const startingOrder = props.reverse;
  const initialPosition = props.position;
  const remembered = initialPosition.current(startingOrder);
  const restoring = () =>
    !!remembered &&
    props.position === initialPosition &&
    props.reverse === startingOrder &&
    props.complete === false &&
    !positions().has(remembered);
  const album = () => (restoring() ? undefined : props.albums[index()]);
  const alphabetName = (row: Album) => props.alphabetTitle?.(row) ?? row.title;
  const letter = (row: Album) =>
    props.alphabetInitial?.(row.reference) ?? albumInitial(alphabetName(row));
  const year = (row: Album) => row.releaseDate?.slice(0, 4) || row.year?.toString() || "—";
  const years = createMemo(() => (props.years ? Array.from(new Set(props.albums.map(year))) : []));
  const [yearWidth, setYearWidth] = createSignal(320);
  const yearStops = createMemo(() => {
    const values = years();
    const capacity = Math.max(2, Math.floor(yearWidth() / 46));
    const count = Math.min(capacity, values.length);
    return Array.from({ length: count }, (_, i) => {
      const band = count === 1 ? 0 : Math.round((i * (values.length - 1)) / (count - 1));
      return values[band]!;
    });
  });
  const alphabet = createMemo(() => {
    const first = new Map<string, number>();
    props.albums.forEach((row, index) => {
      const initial = letter(row);
      if (!first.has(initial)) first.set(initial, index);
    });
    return first;
  });
  const currentLetter = () => (album() ? letter(album()!) : undefined);
  const scale = createMemo(() =>
    props.years
      ? coverAlphabetScale(props.albums.map(year), years())
      : props.scrubByAlbum
        ? undefined
        : coverAlphabetScale(props.albums.map(letter)),
  );
  const rangeValue = () => scale()?.coordinates[index()] ?? index();
  let range: HTMLInputElement | undefined;
  const [rangePointer, setRangePointer] = createSignal<number>();
  const window = createMemo(() =>
    coverWindow(visualIndex(), props.albums.length).map((at) => props.albums[at]!),
  );
  createEffect(
    on([catalog.order, () => props.complete, () => props.position], () => {
      scrub.cancel();
      setSelected(props.position.restore(props.albums, props.reverse, props.complete));
      motion.reset(index());
    }),
  );
  const [dragging, setDragging] = createSignal(false);
  let drag: { id: number; x: number; start: number } | undefined,
    dragged = false;
  const choose = (value: number) => {
    const target = Math.max(0, Math.min(props.albums.length - 1, value));
    const next = props.albums[target];
    if (next) {
      if (target === index()) return;
      setSelected(next.reference);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) motion.reset(target);
      else motion.move(target);
      props.position.select(next.reference);
    }
  };
  const scrub = createCoverScrub((target) => {
    choose(target);
    if (range) range.value = String(rangeValue());
  });
  createEffect(
    on(
      () => props.landing?.(),
      (landing) => {
        if (!landing) return;
        const target = positions().get(landing.reference);
        if (target !== undefined) choose(target);
      },
    ),
  );
  const keyboard = createCoverKeyboard({
    index,
    total: () => props.albums.length,
    cancel: scrub.cancel,
    choose,
  });
  function releaseRange() {
    if (rangePointer() === undefined) return;
    setRangePointer(undefined);
    scrub.finish();
  }
  function endRangePointer(event: PointerEvent) {
    if (rangePointer() === event.pointerId) releaseRange();
  }
  createEffect(() => {
    if (rangePointer() === undefined || !range) return;
    const viewport = range.ownerDocument.defaultView;
    if (!viewport) return;
    viewport.addEventListener("pointerup", endRangePointer, true);
    viewport.addEventListener("pointercancel", endRangePointer, true);
    viewport.addEventListener("blur", releaseRange);
    onCleanup(() => {
      viewport.removeEventListener("pointerup", endRangePointer, true);
      viewport.removeEventListener("pointercancel", endRangePointer, true);
      viewport.removeEventListener("blur", releaseRange);
    });
  });
  onCleanup(() => {
    scrub.dispose();
    motion.dispose();
  });
  let movement = 0;
  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || event.metaKey) return;
    // Consume horizontal gestures even at either end: they still belong to the carousel.
    event.preventDefault();
    movement += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(movement) > 35) {
      choose(index() + Math.sign(movement));
      movement = 0;
    }
  }
  return (
    <Show
      when={album()}
      fallback={
        <Show
          when={restoring()}
          fallback={<EmptyState icon="disc">{t("Aucun album dans cette sélection.")}</EmptyState>}
        >
          <PageLoader />
        </Show>
      }
    >
      <div
        ref={(element) => {
          focusCoverOnMount(element);
          element.addEventListener("wheel", onWheel, { passive: false });
          onCleanup(() => element.removeEventListener("wheel", onWheel));
        }}
        class="cover-flow"
        role="region"
        aria-label={t("Cover Flow")}
        aria-busy={props.busy || undefined}
        tabindex="0"
        onKeyDown={keyboard}
      >
        <div
          class="cover-flow-stage"
          classList={{ "flow-dragging": dragging() }}
          onPointerDown={(event) => {
            if (event.button !== 0 || (event.target as Element).closest("button")) return;
            event.currentTarget.closest<HTMLElement>(".cover-flow")?.focus();
            drag = { id: event.pointerId, x: event.clientX, start: index() };
            dragged = false;
          }}
          onPointerMove={(event) => {
            if (!drag || drag.id !== event.pointerId) return;
            const dx = event.clientX - drag.x;
            const target = coverDragTarget(drag.start, dx, props.albums.length);
            if (target !== undefined) {
              event.currentTarget.setPointerCapture(event.pointerId);
              dragged = true;
              setDragging(true);
              choose(target);
            }
          }}
          onPointerUp={(event) => {
            if (drag?.id === event.pointerId) {
              drag = undefined;
              setDragging(false);
            }
          }}
          onPointerCancel={() => {
            drag = undefined;
            setDragging(false);
            dragged = false;
          }}
          onClick={(event) => {
            if (dragged) {
              event.preventDefault();
              event.stopPropagation();
              dragged = false;
            }
          }}
          onDragStart={(event) => event.preventDefault()}
        >
          <For each={window()}>
            {(row) => {
              const at = () => positions().get(row.reference) ?? 0;
              const distance = () => at() - visualIndex();
              return (
                <article
                  class="cover-flow-card"
                  classList={{ central: at() === index() }}
                  style={{
                    "--offset": distance(),
                    "--depth": Math.abs(distance()),
                    "z-index": 10 - Math.round(Math.abs(distance())),
                    opacity: coverOpacity(distance()),
                  }}
                >
                  <a
                    href={`#/album/${encodeURIComponent(row.reference)}`}
                    tabindex={at() === index() ? 0 : -1}
                    aria-label={row.title}
                    onClick={(event) => {
                      if (dragged) {
                        event.preventDefault();
                        return;
                      }
                      if (at() !== index()) {
                        event.preventDefault();
                        choose(at());
                      }
                    }}
                  >
                    {props.artwork(row)}
                  </a>
                  <Show when={at() === index()}>{props.actions(row)}</Show>
                </article>
              );
            }}
          </For>
        </div>
        <div class="cover-flow-controls">
          <div class="cover-flow-caption" aria-live="polite">
            <div class="cover-flow-title">
              <a href={`#/album/${encodeURIComponent(album()!.reference)}`}>{album()!.title}</a>
              <Show when={!props.caption}>{props.source(album()!)}</Show>
            </div>
            <Show when={props.caption?.(album()!)}>
              {(text) => (
                <small class="cover-flow-detail" title={text()}>
                  <span class="cover-flow-detail-text">{text()}</span>
                  {props.source(album()!)}
                </small>
              )}
            </Show>
            <small>
              {[
                (props.years && album()!.releaseDate) || album()!.year || t("Année inconnue"),
                albumDiscLabel(album()!.discCount),
                releaseCategoryDetail(album()!.releaseCategory),
                `${index() + 1}/${props.albums.length}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
        </div>
        <Show when={props.showAlphabet !== false}>
          <div class="cover-flow-alphabet" role="group" aria-label={t("Parcourir les pochettes")}>
            <For each={alphabetLetters}>
              {(letter) => {
                const index = () => alphabet().get(letter);
                const name = () => {
                  const at = index();
                  if (at !== undefined) return `${letter} · ${alphabetName(props.albums[at]!)}`;
                  return props.availableLetters?.includes(letter)
                    ? t("Aller à la lettre {0}", letter)
                    : t("{0} · Aucun album", letter);
                };
                return (
                  <button
                    type="button"
                    aria-label={name()}
                    disabled={index() === undefined && !props.availableLetters?.includes(letter)}
                    aria-current={letter === currentLetter() ? "true" : undefined}
                    onClick={() => {
                      scrub.cancel();
                      const at = index();
                      if (!props.onLetter?.(letter) && at !== undefined) choose(at);
                    }}
                  >
                    {letter}
                  </button>
                );
              }}
            </For>
          </div>
        </Show>
        <Show when={props.years}>
          <div
            class="cover-flow-alphabet cover-flow-years"
            role="group"
            aria-label={t("Année")}
            ref={(node) => {
              const observer = new ResizeObserver(([entry]) => {
                if (entry) setYearWidth(entry.contentRect.width);
              });
              observer.observe(node);
              onCleanup(() => observer.disconnect());
            }}
          >
            <div>
              <For each={yearStops()}>
                {(stop) => (
                  <button
                    type="button"
                    style={{ left: (100 * (years().indexOf(stop) + 0.5)) / years().length + "%" }}
                    aria-current={year(album()!) === stop ? "true" : undefined}
                    onClick={() => {
                      scrub.cancel();
                      choose(props.albums.findIndex((row) => year(row) === stop));
                    }}
                  >
                    {stop}
                  </button>
                )}
              </For>
            </div>
          </div>
        </Show>
        <ScrubRange
          ref={(element) => {
            range = element;
            onCleanup(() => {
              range = undefined;
              setRangePointer(undefined);
              scrub.cancel();
            });
          }}
          data-scrubbing={rangePointer() === undefined ? undefined : ""}
          min="0"
          max={scale()?.max ?? Math.max(0, props.albums.length - 1)}
          step="1"
          value={rangeValue()}
          aria-valuetext={
            (props.years ? year(album()!) + " · " : "") +
            album()!.title +
            " · " +
            (index() + 1) +
            "/" +
            props.albums.length
          }
          aria-label={t("Parcourir les pochettes")}
          onKeyDown={(event) => keyboard(event, true)}
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0 && rangePointer() === undefined)
              setRangePointer(event.pointerId);
          }}
          onLostPointerCapture={endRangePointer}
          onChange={scrub.finish}
          onInput={(event) => {
            const value = event.currentTarget.valueAsNumber;
            scrub.move(scale()?.index(value) ?? value);
          }}
        />
      </div>
    </Show>
  );
}
