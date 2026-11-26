import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
  type Accessor,
  type JSX,
} from "solid-js";
import { t } from "../i18n";
import { Icon } from "../components/Icon";
import type { PhysicalRecord } from "./model";
import type { PhysicalApi } from "./controller";
/** Object-scoped alpha layers are stable and never rewrite the original image or condition. */
export function PhysicalCover(props: {
  row: PhysicalRecord;
  src?: string | undefined;
  clean?: boolean;
  children?: JSX.Element;
}) {
  const wear = () =>
    props.clean ? { edges: 0, ring: 0, creases: 0, fading: 0, scuffs: 0 } : props.row.item.wear;
  const seed = () => Number.parseInt(props.row.id.slice(-6), 16) || 1;
  return (
    <div
      class={`physical-cover physical-cover-${props.row.item.format}`}
      style={{
        "--wear-edges": wear().edges / 100,
        "--wear-ring": wear().ring / 100,
        "--wear-creases": wear().creases / 100,
        "--wear-fading": wear().fading / 100,
        "--wear-scuffs": wear().scuffs / 100,
      }}
    >
      <Show
        when={props.src}
        fallback={
          <div class="physical-cover-fallback">
            <Icon name={props.row.item.format === "cassette" ? "cassette" : "disc"} />
            <strong>{props.row.item.title || "PHÉMIOS"}</strong>
            <span>{props.row.item.artist}</span>
          </div>
        }
      >
        <img src={props.src} alt="" loading="lazy" />
      </Show>
      <span class="physical-wear physical-wear-fading" aria-hidden="true" />
      <span class="physical-wear physical-wear-edges" aria-hidden="true" />
      <span class="physical-wear physical-wear-ring" aria-hidden="true" />
      <svg
        class="physical-wear physical-wear-creases"
        viewBox="0 0 300 300"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d={`M0 ${32 + (seed() % 50)} L${100 + (seed() % 80)} 0 M300 ${190 + (seed() % 80)} L${110 + (seed() % 160)} 300 M0 273 L27 300`}
          fill="none"
          stroke="#e9dfc9"
          stroke-width="2"
        />
        <path d="M2 269 L27 294 M292 0 L300 19" stroke="#332b23" stroke-width="3" />
      </svg>
      <svg class="physical-wear physical-wear-scuffs" viewBox="0 0 300 300" aria-hidden="true">
        <For each={Array.from({ length: 8 }, (_, i) => i)}>
          {(i) => (
            <path
              d={`M${(seed() + i * 37) % 260} ${(seed() + i * 61) % 250} l${20 + i * 3} ${-8 - i * 2}`}
              stroke="#eee8de"
              stroke-width="1"
              opacity=".7"
            />
          )}
        </For>
      </svg>
      {props.children}
    </div>
  );
}
export function encodePhoto(bytes: Uint8Array) {
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += 4096)
    chunks.push(
      Array.from(bytes.subarray(start, start + 4096), (b) => b.toString(16).padStart(2, "0")).join(
        "",
      ),
    );
  return chunks.join("");
}
export function decodePhoto(hex: string) {
  if (hex.length > 12 * 1024 * 1024 || hex.length % 2 || !/^[0-9a-f]*$/.test(hex))
    throw Error("Photo physique invalide.");
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++)
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}
/** Each displayed thumbnail owns/revokes its object URL; no original is retained by a retired view. */
export function PhysicalImage(props: {
  row: PhysicalRecord;
  api: PhysicalApi;
  photo?: string | undefined;
  size?: number;
  fallback?: string | undefined;
  children: (src: Accessor<string | undefined>) => JSX.Element;
}) {
  const [src, setSrc] = createSignal<string>(),
    [failed, setFailed] = createSignal(false);
  let ticket = 0,
    url: string | undefined;
  const clear = () => {
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  };
  createEffect(() => {
    const id = props.row.id,
      photo = props.photo ?? props.row.photos[0]?.id,
      size = props.size ?? 400;
    const current = ++ticket;
    clear();
    setSrc(undefined);
    setFailed(false);
    if (!photo) return;
    void props
      .api("/api/me/v1/physical-photo", { item: id, id: photo, size: String(size) })
      .then((raw) => {
        if (current !== ticket) return;
        const data = raw as { hex: string; extension: string };
        if (!["jpg", "png"].includes(data.extension) || typeof data.hex !== "string")
          throw Error("Photo physique invalide.");
        url = URL.createObjectURL(
          new Blob([decodePhoto(data.hex)], {
            type: data.extension === "jpg" ? "image/jpeg" : "image/png",
          }),
        );
        setSrc(url);
      })
      .catch(() => {
        if (current === ticket) setFailed(true);
      });
  });
  onCleanup(() => {
    ticket++;
    clear();
  });
  const content = props.children(() => src() ?? props.fallback);
  return (
    <>
      {content}
      <Show when={failed()}>
        <small class="physical-photo-error" role="status">
          {t("Photo indisponible")}
        </small>
      </Show>
    </>
  );
}
