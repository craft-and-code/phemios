import { t } from "../i18n";
/** Command admission is not a pause acknowledgement: wait for the actor's terminal clock. */
export async function waitForPlaybackPause(options: {
  current?: () => boolean;
  busy: () => boolean;
  status: () => string;
  pause: () => Promise<unknown>;
  refresh: () => Promise<void>;
}) {
  const deadline = performance.now() + 3000;
  const current = options.current ?? (() => true);
  const active = () => ["playing", "connecting"].includes(options.status());
  const tick = async () => {
    if (performance.now() >= deadline)
      throw Error(t("La mise en pause de la lecture n’a pas pu être confirmée."));
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  };
  while (current() && options.busy()) await tick();
  if (!current() || !active()) return;
  await options.pause();
  while (current() && active()) {
    await tick();
    if (current()) await options.refresh();
  }
}
