import { Feedback } from "./Feedback";
import { IconButton } from "../../packages/ui/IconButton";
import { readCountryBorders } from "../geography/borders";
import { ChoiceSelect } from "./ChoiceSelect";
import { countryFocus } from "../geography/geometry";
import { t, countryName as displayCountry } from "../i18n";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
  untrack,
  Show,
} from "solid-js";
import {
  countryAt,
  globePoint,
  unproject,
  wrapLongitude,
  type Country,
  type Point,
} from "../geography/projection";
import { additiveCountrySelection, isMac } from "../library/selection";
import { createBrowserGlobeInertia, flingVelocity, type DragSample } from "../geography/inertia";
import { drawGlobe } from "../geography/draw";
import type { Artist } from "../library/types";
import { Icon } from "./Icon";
const names = new Intl.DisplayNames(["fr"], { type: "region" });
const countryName = (code: string) => (/^[A-Z]{2}$/.test(code) ? names.of(code) : undefined);
/** Locally bundled borders and a keyboard-accessible globe with finite drag inertia. */
export function CountryGlobe(props: {
  directory?: boolean;
  /** Fixed source illustration: no selection, focus, rotation or zoom controls. */
  readonly?: boolean;
  /** Show the explorer's usage guidance on first render; native disclosure toggling stays available. */
  helpInitiallyOpen?: boolean;
  /** Reserve the expanded help's natural responsive height while the native disclosure is closed. */
  reserveHelpSpace?: boolean;
  /** Country browsing groups its controls below the caption, beside the sphere. */
  controlsInCaption?: boolean;
  focus?: string | undefined;
  onReset?: () => string;
  /** Optional local geometry loader; the app defaults to its bundled HTTP asset. */
  loadCountries?: (() => Promise<readonly Country[]>) | undefined;
  artists: readonly Pick<Artist, "country" | "countryCode">[];
  selected: readonly (string | null)[];
  onSelect: (value: string | undefined, additive?: boolean) => void;
}) {
  const [countries] = createResource(async () => {
    if (props.loadCountries) return props.loadCountries();
    return readCountryBorders();
  });
  const [center, setCenter] = createSignal<Point>([8, 22]),
    [zoom, setZoom] = createSignal(props.readonly ? 2 : 1),
    [hover, setHover] = createSignal<Country | undefined>();
  let canvas: HTMLCanvasElement | undefined;
  let frame = 0;
  let keyboardFocus = false;
  let drag:
    | { id: number; x: number; y: number; center: Point; moved: boolean; samples: DragSample[] }
    | undefined;
  const motion = createBrowserGlobeInertia(center, setCenter);
  const cancelDrag = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) {
      drag = undefined;
      motion.stop();
    }
  };
  onCleanup(motion.stop);
  const codeFor = (artist: Pick<Artist, "country" | "countryCode">) =>
    artist.countryCode ??
    countries()?.find((c) => c.name === artist.country || countryName(c.code) === artist.country)
      ?.code;
  // Frame and pointer callbacks read owned snapshots rather than instantiate JSX prop memos.
  const available = createMemo(
    () =>
      new Set(
        props.directory
          ? (countries() ?? []).map((country) => country.code)
          : props.artists.map(codeFor).filter((code): code is string => !!code),
      ),
  );
  const selectedCodes = createMemo(() => {
    const selected = props.selected;
    const origins = new Set(
      props.artists.filter((artist) => selected.includes(artist.country)).map(codeFor),
    );
    return new Set(
      (countries() ?? [])
        .filter(
          (c) =>
            origins.has(c.code) ||
            selected.some(
              (value) => value === c.name || value === countryName(c.code) || value === c.code,
            ),
        )
        .map((c) => c.code),
    );
  });
  const focusCountry = (value: string | undefined) => {
    if (!value) return;
    const country = countries()?.find(
      (country) =>
        value === country.code || value === country.name || value === countryName(country.code),
    );
    if (country) {
      const point = countryFocus(country);
      if (point.every(Number.isFinite)) {
        if (props.readonly) setCenter([point[0], point[1]]);
        else motion.focus([point[0], point[1]]);
      }
    }
  };
  createEffect(() => {
    const value = props.focus;
    if (countries()) untrack(() => focusCountry(value));
  });
  const selectCountry = (code: string) => {
    const country = countries()?.find((row) => row.code === code);
    const match = props.artists.find((artist) => codeFor(artist) === code);
    props.onSelect(
      code
        ? props.directory
          ? code
          : (match?.country ?? countryName(code) ?? country?.name ?? code)
        : undefined,
    );
    if (code) focusCountry(code);
  };
  const redraw = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (canvas)
        drawGlobe(
          canvas,
          countries() ?? [],
          center(),
          zoom(),
          selectedCodes(),
          available(),
          keyboardFocus,
        );
    });
  };
  createEffect(() => {
    countries();
    center();
    zoom();
    void props.selected;
    void props.artists;
    redraw();
  });
  onMount(() => {
    const observer = new ResizeObserver(redraw);
    const visibility = () => {
      if (document.hidden) {
        motion.stop();
        drag = undefined;
      }
    };
    document.addEventListener("visibilitychange", visibility);
    if (canvas) observer.observe(canvas);
    onCleanup(() => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      cancelAnimationFrame(frame);
    });
  });
  const zoomBy = (delta: number) => {
    motion.stop();
    drag = undefined;
    setZoom((value) => Math.min(2.4, Math.max(0.8, value + delta)));
  };
  const pointAt = (event: MouseEvent) => {
    if (!canvas) return null;
    const box = canvas.getBoundingClientRect();
    return globePoint(
      [event.clientX - box.left, event.clientY - box.top],
      box.width,
      box.height,
      zoom(),
    );
  };
  const pick = (event: PointerEvent) => {
    const hit = pointAt(event);
    const point = hit ? unproject(hit, center()) : null;
    return point ? countryAt(point, countries() ?? []) : undefined;
  };
  function move(event: PointerEvent) {
    if (props.readonly) return;
    if (canvas)
      canvas.style.cursor = drag
        ? "grabbing"
        : pick(event)
          ? "pointer"
          : pointAt(event)
            ? "grab"
            : "default";
    if (drag) {
      if (drag.id !== event.pointerId) return;
      const time = performance.now();
      drag.samples = [
        ...drag.samples.filter((sample) => time - sample.time <= 80),
        { x: event.clientX, y: event.clientY, time },
      ].slice(-32);
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) drag.moved = true;
      if (drag.moved)
        setCenter([
          wrapLongitude(drag.center[0] - ((event.clientX - drag.x) * 0.45) / zoom()),
          Math.max(-80, Math.min(80, drag.center[1] + ((event.clientY - drag.y) * 0.35) / zoom())),
        ]);
    } else setHover(pick(event));
  }
  function finish(event: PointerEvent) {
    if (props.readonly) return;
    if (!drag || drag.id !== event.pointerId) return;
    const held = drag;
    if (!drag.moved) {
      const country = pick(event);
      if (country) {
        const match = props.artists.find((a) => codeFor(a) === country.code);
        props.onSelect(
          props.directory
            ? country.code
            : (match?.country ?? countryName(country.code) ?? country.name),
          additiveCountrySelection(event, isMac()),
        );
        setHover(country);
      }
    }
    drag = undefined;
    if (canvas) canvas.style.cursor = pick(event) ? "pointer" : pointAt(event) ? "grab" : "default";
    if (held.moved) {
      setHover(undefined);
      motion.start(flingVelocity(held.samples, performance.now(), zoom()));
    }
  }
  const helpHeading = () => (
    <>
      <Icon name="chevron-right" />
      <span>{t("Comment utiliser le globe")}</span>
    </>
  );
  const helpText = () => (
    <p>
      {t(
        "Tournez le globe, zoomez et choisissez un pays. Les pays représentés dans la bibliothèque sont illuminés.",
      )}{" "}
      {isMac() ? t("⌘ + clic") : t("Ctrl + clic")}{" "}
      {t("pour ajouter ou retirer un pays de la sélection.")}{" "}
    </p>
  );
  const zoomControls = () => (
    <div class="globe-zoom">
      <button
        class="icon-button"
        aria-label={props.readonly ? t("Globe du pays d’origine") : t("Agrandir le globe")}
        onClick={() => zoomBy(0.2)}
      >
        <Icon name="plus" />
      </button>
      <button
        class="icon-button"
        aria-label={props.readonly ? t("Globe du pays d’origine") : t("Réduire le globe")}
        onClick={() => zoomBy(-0.2)}
      >
        <Icon name="minus" />
      </button>
      <IconButton
        class="icon-button"
        label={props.readonly ? t("Globe du pays d’origine") : t("Réinitialiser le globe")}
        onClick={() => {
          motion.stop();
          drag = undefined;
          setCenter([8, 22]);
          setZoom(1);
          setHover(undefined);
          if (props.onReset) focusCountry(props.onReset());
        }}
        icon={<Icon name="refresh" />}
      />
    </div>
  );
  return (
    <div class="globe-panel" classList={{ "globe-readonly": props.readonly }}>
      <Show when={!props.readonly && countries()?.length}>
        <label class="radio-globe-country">
          {t("Pays")}
          <ChoiceSelect
            label={t("Pays")}
            value={[...selectedCodes()][0] ?? ""}
            onChange={selectCountry}
            options={[
              { value: "", label: t("Tous") },
              ...(countries() ?? [])
                .slice()
                .sort((a, b) =>
                  displayCountry(a.code, a.name).localeCompare(displayCountry(b.code, b.name)),
                )
                .map((country) => ({
                  value: country.code,
                  label: displayCountry(country.code, country.name),
                })),
            ]}
          />
        </label>
      </Show>
      <div class="globe-display">
        <canvas
          ref={(element) => {
            canvas = element;
          }}
          tabindex={props.readonly ? undefined : 0}
          role="img"
          aria-label={
            props.readonly
              ? t("Globe du pays d’origine")
              : t(
                  "Globe des pays. Glissez pour tourner, molette pour zoomer. Flèches au clavier, plus et moins pour le zoom. Command-clic sur Mac, Control-clic ailleurs pour sélectionner plusieurs pays. Les boutons Pays offrent la sélection au clavier.",
                )
          }
          onPointerDown={(event) => {
            if (props.readonly) return;
            event.preventDefault();
            if (event.button !== 0 || drag || !pointAt(event)) return;
            motion.stop();
            keyboardFocus = false;
            redraw();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              center: center(),
              moved: false,
              samples: [{ x: event.clientX, y: event.clientY, time: performance.now() }],
            };
          }}
          onFocus={(event) => {
            keyboardFocus = event.currentTarget.matches(":focus-visible");
            redraw();
          }}
          onBlur={() => {
            keyboardFocus = false;
            redraw();
          }}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={cancelDrag}
          onLostPointerCapture={cancelDrag}
          onWheel={(event) => {
            if (props.readonly) return;
            if (!pointAt(event)) return;
            event.preventDefault();
            zoomBy(event.deltaY < 0 ? 0.1 : -0.1);
          }}
          onKeyDown={(event) => {
            if (props.readonly) return;
            const [lon, lat] = center();
            const values: Record<string, Point> = {
              ArrowLeft: [lon - 10, lat],
              ArrowRight: [lon + 10, lat],
              ArrowUp: [lon, Math.min(80, lat + 10)],
              ArrowDown: [lon, Math.max(-80, lat - 10)],
              Home: [8, 22],
            };
            const value = values[event.key];
            if (value) {
              motion.stop();
              drag = undefined;
              event.preventDefault();
              setCenter([wrapLongitude(value[0]), value[1]]);
            } else if (["+", "=", "-"].includes(event.key)) {
              event.preventDefault();
              zoomBy(event.key === "-" ? -0.1 : 0.1);
            }
          }}
        />
        <Show when={!props.readonly && !props.controlsInCaption}>{zoomControls()}</Show>
      </div>
      <Show when={!props.readonly}>
        <div class="globe-caption">
          <p class="eyebrow">{t("EXPLORATION GÉOGRAPHIQUE")}</p>
          <p class="globe-country" aria-live="polite">
            {hover() ? displayCountry(hover()!.code, hover()!.name) : t("Explorez les pays")}
          </p>
          <div class="globe-help-frame">
            <details class="globe-help" open={props.helpInitiallyOpen}>
              <summary>{helpHeading()}</summary>
              {helpText()}
            </details>
            <Show when={props.reserveHelpSpace}>
              <div class="globe-help-reservation" aria-hidden="true" inert>
                <div class="globe-help-heading">{helpHeading()}</div>
                {helpText()}
              </div>
            </Show>
          </div>
          <Show when={countries.error}>
            <Feedback
              error
              message={t("Impossible de charger les frontières. Utilisez les boutons de pays.")}
            />
          </Show>
          <Show when={props.controlsInCaption}>{zoomControls()}</Show>
        </div>
      </Show>
      <Show when={props.readonly && countries.error}>
        <Feedback
          error
          message={t("Impossible de charger le globe. Le pays reste indiqué ci-dessous.")}
        />
      </Show>
    </div>
  );
}
