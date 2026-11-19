import { createEffect, createSignal, on, onCleanup } from "solid-js";
import type { SearchOwner } from "../library/global-search";
import {
  findRecognizedAlbums,
  recognizedAlbumHref,
  type RecognitionState,
} from "../library/track-recognition";
import { cancelRecognition, requestAede, startRecognition } from "../platform/desktop";

const recognitionHash = "#/identify";

/** Keep the result for Back, but drop live microphone work as soon as the user leaves. */
export function createRecognition(input: {
  available: () => boolean;
  visible: () => boolean;
  scope: () => string;
  owners: () => readonly SearchOwner[];
  navigate: (hash: string) => unknown;
}) {
  const [state, setState] = createSignal<RecognitionState>({ kind: "idle" });
  let active: number | undefined;
  function stop(clear = false) {
    if (active !== undefined) {
      const id = active;
      active = undefined;
      void cancelRecognition(id).catch(() => {});
      clear = true;
    }
    if (clear) setState({ kind: "idle" });
  }
  createEffect(
    on(input.visible, (visible) => {
      if (!visible) stop();
    }),
  );
  createEffect(on(input.scope, () => stop(true), { defer: true }));
  onCleanup(() => stop(true));

  async function start() {
    if (!input.available()) return;
    input.navigate(recognitionHash);
    if (!input.visible() || active !== undefined) return;
    const id = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const scope = input.scope();
    const current = () => active === id && input.visible() && input.scope() === scope;
    active = id;
    setState({ kind: "listening" });
    try {
      const reply = await startRecognition(id);
      if (!current()) return;
      if (reply.status === "match") {
        setState({ kind: "result", track: reply });
        const result = await findRecognizedAlbums(
          reply,
          input.owners(),
          (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
          current,
        );
        if (!current()) return;
        setState({ kind: "result", track: reply, ...result });
        active = undefined;
        const match = result.albums[0];
        if (match && result.albums.length === 1 && !result.incomplete)
          input.navigate(recognizedAlbumHref(match.reference));
      } else if (reply.status === "no_match") setState({ kind: "no_match" });
      else if (reply.status === "cancelled") setState({ kind: "idle" });
      else setState({ kind: "error", error: reply.status });
    } catch (error) {
      if (!current()) return;
      const code = error instanceof Error ? error.message : "";
      setState({
        kind: "error",
        error:
          code === "recognition_busy" || code === "recognition_unavailable"
            ? code
            : "service_error",
      });
    } finally {
      if (active === id) active = undefined;
    }
  }
  return { state, start, stop: () => stop(true) };
}
