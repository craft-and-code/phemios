import { createEffect, createSignal, on, onCleanup } from "solid-js";
import type { createMtvSession } from "./session";
import type { createMtvWindow } from "./window";
/** Transfer only the video, retaining owner intent while a public frame acknowledges Pause. */
export function createMtvDisplay(options: {
  visible: () => boolean;
  allowed: () => boolean;
  session: ReturnType<typeof createMtvSession>;
  popup: ReturnType<typeof createMtvWindow>;
  fail: (message: string) => void;
}) {
  const { session, popup, allowed } = options;
  const [moving, setMoving] = createSignal(false);
  let displayTicket = 0;
  createEffect(
    on([options.visible, session.active, allowed, session.playbackPaused], () => {
      const ticket = ++displayTicket;
      const current = () => ticket === displayTicket && allowed() && session.active();
      if (!allowed() || !session.active()) {
        setMoving(false);
        void popup.close(true).catch((failure) => options.fail(String(failure)));
        return;
      }
      const detached = !options.visible() && !session.playbackPaused();
      if (!moving() && detached === !!popup.target()) return;
      setMoving(true);
      void (async () => {
        await session.suspendDisplay(current);
        if (!current()) return;
        if (detached) {
          if (!(await popup.open())) {
            if (!current()) return;
            session.pause();
            throw Error(popup.error());
          }
        } else await popup.close(true);
      })()
        .catch((failure) => {
          if (current()) {
            session.pause();
            options.fail(String(failure));
          }
        })
        .finally(() => {
          if (ticket === displayTicket) {
            session.restoreDisplay();
            setMoving(false);
          }
        });
    }),
  );
  onCleanup(() => {
    displayTicket++;
  });
  return { moving };
}
