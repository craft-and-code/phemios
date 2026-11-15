import { createEffect, on, onCleanup, untrack, type Accessor } from "solid-js";
import type { createBiographyReading, RetainedBiography } from "./biography-reading-state";

/** A child reader temporarily replaces the shell return action without changing catalogue history. */
export interface BiographyReturn {
  label: string;
  back: () => void;
}
export type BiographyNavigation = (value: BiographyReturn | undefined) => void;
export interface BiographyReaderNavigation {
  retainedBiography?: RetainedBiography | undefined;
  onRetainBiography: (reading: RetainedBiography | undefined) => void;
  onBiographyNavigation: BiographyNavigation;
}

/** Keep reader history separate from the toolbar action that closes it. */
export function bindBiographyNavigation(
  biography: ReturnType<typeof createBiographyReading>,
  name: Accessor<string>,
  navigation: BiographyReaderNavigation,
) {
  createEffect(() => {
    const retained = biography.retainedReading();
    untrack(() => navigation.onRetainBiography(retained));
    navigation.onBiographyNavigation(
      retained ? { label: name() || retained.article.title, back: biography.back } : undefined,
    );
  });
  createEffect(
    on(
      () => !!biography.reading(),
      (reading) => {
        if (reading) document.getElementById("content")?.scrollTo({ top: 0 });
      },
      { defer: true },
    ),
  );
  onCleanup(() => navigation.onBiographyNavigation(undefined));
}
