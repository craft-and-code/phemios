import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  on,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { PageLoader } from "./PageLoader";
import type {
  ApplicationAdmission,
  createApplicationControls,
} from "../library/application-controls";
import { imageDescription, type ImageFacts } from "../library/detail-format";
import type { FolderContent } from "./folder-browser/model";
import "./ArtistSlideshow.css";

export interface ArtistSlide {
  id: string;
  title: string;
  url?: string;
  imageFacts?: ImageFacts | undefined;
  load?: (signal: AbortSignal) => Promise<FolderContent>;
}

export type SlideshowApplication = {
  controls: ReturnType<typeof createApplicationControls>;
  allowed: (admission: ApplicationAdmission) => boolean;
};

/** Decode the selected frame first and retain only a small thumbnail window. */
export function ArtistSlideshow(props: {
  title: string;
  slides: readonly ArtistSlide[];
  durationMs: number;
  loading?: boolean;
  message?: string;
  cover?: boolean;
  fallback?: JSX.Element;
  application?: SlideshowApplication | undefined;
  onClose: () => void;
}) {
  let dialog: HTMLDialogElement | undefined;
  let heading: HTMLHeadingElement | undefined;
  let touch: { x: number; y: number } | undefined;
  const [selection, select] = createSignal<string>(),
    [playing, setPlaying] = createSignal(false);
  const index = createMemo(() =>
    Math.max(
      0,
      props.slides.findIndex((slide) => slide.id === selection()),
    ),
  );
  const [loaded, setLoaded] = createSignal(new Map<ArtistSlide, FolderContent>());
  const [failure, setFailure] = createSignal<{ slide: ArtistSlide; url: string | undefined }>();
  const [decoded, setDecoded] = createSignal<{
    slide: ArtistSlide;
    url: string;
    width: number;
    height: number;
  }>();
  const active = () => props.slides[index()];
  const multiple = createMemo(() => props.slides.length > 1);
  const url = (slide: ArtistSlide | undefined) =>
    slide?.load ? loaded().get(slide)?.url : slide?.url;
  const currentUrl = createMemo(() => url(active()));
  const failed = createMemo(() => {
    const frame = failure();
    return !!frame && frame.slide === active() && frame.url === currentUrl();
  });
  const description = createMemo(() => {
    const frame = decoded();
    const slide = active();
    if (!frame || !slide || frame.slide !== slide || frame.url !== currentUrl() || failed())
      return "";
    const facts = slide.load ? loaded().get(slide)?.imageFacts : slide.imageFacts;
    return imageDescription(frame.width, frame.height, facts);
  });
  const imageFacts = () => (
    <Show when={description()}>
      <p class="artist-slide-image-facts">{description()}</p>
    </Show>
  );
  const label = () => t(props.cover ? "Pochette de {0}" : "Diaporama : {0}", props.title);
  const windowSlides = createMemo(() => {
    const start = Math.max(0, Math.min(index() - 2, props.slides.length - 5));
    return props.slides.slice(start, start + 5);
  });
  function close() {
    dialog?.close();
    props.onClose();
  }
  function move(step: number) {
    const size = props.slides.length;
    if (size) select(props.slides[(index() + step + size) % size]?.id);
  }
  props.application?.controls.register("image_viewer", (command, admission) => {
    if (!props.application?.allowed(admission)) throw Error("Phémios account changed");
    const { operation } = command;
    switch (operation) {
      case "select": {
        const slide = command.image ? props.slides[command.image - 1] : undefined;
        if (!slide) throw Error("Image number is outside this viewer");
        select(slide.id);
        break;
      }
      case "next":
        move(1);
        break;
      case "previous":
        move(-1);
        break;
      case "play":
        if (!multiple()) throw Error("The viewer contains fewer than two images");
        setPlaying(true);
        break;
      case "pause":
        setPlaying(false);
        break;
      case "close":
        close();
        return { closed: true };
    }
    const slide = active();
    return {
      image: slide ? index() + 1 : null,
      total: props.slides.length,
      title: slide?.title.slice(0, 512) ?? null,
      original_details: description() || null,
      loading: !!props.loading || (!!slide && !failed() && !description()),
      playing: playing(),
      failed: failed(),
      message: props.message?.slice(0, 512) || null,
    };
  });
  createEffect(
    on(active, () => {
      setFailure(undefined);
      setDecoded(undefined);
    }),
  );
  createEffect(
    on([active, windowSlides], ([selected, nearby]) => {
      const abort = new AbortController();
      const keep = new Set(nearby.filter((slide) => !slide.url || slide === selected));
      const retained = new Map(loaded());
      for (const [slide, frame] of retained) {
        if (keep.has(slide)) continue;
        frame.dispose?.();
        retained.delete(slide);
      }
      setLoaded(retained);
      onCleanup(() => abort.abort());
      if (!selected) return;
      if (selection() === undefined) select(selected.id);
      void (async () => {
        for (const slide of [
          selected,
          ...nearby.filter((slide) => slide !== selected && !slide.url),
        ]) {
          if (!slide.load || loaded().has(slide) || abort.signal.aborted) continue;
          try {
            const frame = await slide.load(abort.signal);
            if (abort.signal.aborted || !frame.url) {
              frame.dispose?.();
              if (!abort.signal.aborted && slide === selected)
                setFailure({ slide: selected, url: undefined });
              continue;
            }
            setLoaded((previous) => new Map(previous).set(slide, frame));
          } catch {
            if (!abort.signal.aborted && slide === selected)
              setFailure({ slide: selected, url: undefined });
          }
        }
      })();
    }),
  );
  createEffect(() => {
    if (!playing() || !multiple()) return;
    const slide = active();
    const image = decoded();
    if (!slide || (!failed() && (image?.slide !== slide || image.url !== currentUrl()))) return;
    const timer = setTimeout(() => move(1), props.durationMs);
    onCleanup(() => clearTimeout(timer));
  });
  onMount(() => {
    dialog?.showModal();
    heading?.focus({ preventScroll: true });
  });
  onCleanup(() => {
    dialog?.close();
    for (const frame of loaded().values()) frame.dispose?.();
  });
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="artist-slideshow"
        aria-label={label()}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        on:keydown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }}
        on:keyup={(event) => {
          if (event.key !== "Escape") return;
          // Keep the dialog mounted until WebKit has delivered the entire fullscreen shortcut.
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        <header>
          <h2
            ref={(element) => {
              heading = element;
            }}
            tabindex="-1"
          >
            {props.cover ? props.title : label()}
          </h2>
          <button
            class="icon-button quiet icon-close"
            type="button"
            aria-label={t(props.cover ? "Fermer la pochette" : "Fermer")}
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </header>
        <Show when={props.message}>
          <p class="notice">{props.message}</p>
        </Show>
        <div
          class="artist-slide-stage"
          onPointerDown={(event) => {
            if (event.pointerType === "touch") touch = { x: event.clientX, y: event.clientY };
          }}
          onPointerCancel={() => {
            touch = undefined;
          }}
          onPointerUp={(event) => {
            const start = touch;
            touch = undefined;
            if (!start || event.pointerType !== "touch") return;
            const dx = event.clientX - start.x,
              dy = event.clientY - start.y;
            if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
          }}
        >
          <Show
            when={active()}
            keyed
            fallback={
              props.loading ? (
                <PageLoader inline />
              ) : (
                (props.fallback ?? <p>{t("Aucune image disponible pour cet artiste.")}</p>)
              )
            }
          >
            {(slide) => (
              <Show
                when={!failed()}
                fallback={<p>{t("Cette image ne peut pas être affichée.")}</p>}
              >
                <Show when={url(slide)} fallback={<PageLoader inline />} keyed>
                  {(source) => (
                    <img
                      src={source}
                      alt={slide.title}
                      onLoad={({ currentTarget }) => {
                        if (active() === slide && currentUrl() === source)
                          setDecoded({
                            slide,
                            url: source,
                            width: currentTarget.naturalWidth,
                            height: currentTarget.naturalHeight,
                          });
                      }}
                      onError={() => {
                        if (active() === slide && currentUrl() === source)
                          setFailure({ slide, url: source });
                      }}
                    />
                  )}
                </Show>
              </Show>
            )}
          </Show>
        </div>
        <Show when={props.cover && description()}>
          <footer class="artist-slide-cover-footer">{imageFacts()}</footer>
        </Show>
        <Show when={!props.cover && active()}>
          {(slide) => (
            <footer>
              <div class="artist-slide-caption">
                <div class="artist-slide-controls">
                  <button
                    class="icon-button"
                    type="button"
                    aria-label={t("Image précédente")}
                    disabled={props.slides.length < 2}
                    onClick={() => move(-1)}
                  >
                    <Icon name="back" />
                  </button>
                  <button
                    class="icon-button"
                    type="button"
                    aria-label={
                      playing() ? t("Mettre le diaporama en pause") : t("Lancer le diaporama")
                    }
                    disabled={props.slides.length < 2}
                    onClick={() => setPlaying(!playing())}
                  >
                    <Icon name={playing() ? "pause" : "play"} />
                  </button>
                  <button
                    class="icon-button"
                    type="button"
                    aria-label={t("Image suivante")}
                    disabled={props.slides.length < 2}
                    onClick={() => move(1)}
                  >
                    <Icon name="forward" />
                  </button>
                  <span>
                    {index() + 1}/{props.slides.length} · {slide().title}
                  </span>
                </div>
                {imageFacts()}
              </div>
              <div class="artist-slide-thumbnails">
                <For each={windowSlides()}>
                  {(item) => (
                    <button
                      type="button"
                      aria-label={item.title}
                      title={item.title}
                      aria-pressed={item.id === slide().id}
                      onClick={() => select(item.id)}
                    >
                      <Show when={item.url ?? url(item)} fallback={<Icon name="image" />}>
                        {(source) => <img src={source()} alt="" />}
                      </Show>
                    </button>
                  )}
                </For>
              </div>
            </footer>
          )}
        </Show>
      </dialog>
    </Portal>
  );
}
