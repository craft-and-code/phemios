import { createMemo, onCleanup, Show } from "solid-js";
import { HistoryResetView } from "./HistoryResetView";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { historyResetAllowed } from "../library/history-actions";

/** Bind a destructive reset and its result to the account and source that opened it. */
export function HistoryReset(props: { onReset: () => void }) {
  const library = useLibrary();
  const scope = createMemo(() => ({ account: library.session(), source: library.source() }));
  let active = true;
  onCleanup(() => {
    active = false;
  });
  return (
    <Show when={scope()} keyed>
      {(held) => (
        <HistoryResetView
          writable={historyResetAllowed(held.account)}
          readOnly={held.account?.account.role === "auditor"}
          onConfirm={async () => {
            const { account, source } = held;
            if (!account || !historyResetAllowed(account) || scope() !== held) return;
            await requestAede(
              "/api/me/v1/history",
              {},
              "DELETE",
              { confirm: true },
              source,
              account,
            );
            if (active && scope() === held) props.onReset();
          }}
        />
      )}
    </Show>
  );
}
