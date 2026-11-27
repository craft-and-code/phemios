import { createMemo, createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { sourceLabel } from "../library/sources";
import { ListenBrainzSettingsView } from "../components/ListenBrainzSettingsView";
/** Replacing the exact login remounts and clears the ephemeral credential draft. */
export function SettingsListenBrainz() {
  const library = useLibrary();
  const scope = createMemo(() => ({ source: library.source(), owner: library.session() }));
  return (
    <Show when={scope()} keyed>
      {(held) => {
        const [token, setToken] = createSignal("");
        const service = library.listenBrainz;
        return (
          <ListenBrainzSettingsView
            account={`${sourceLabel(held.source)} · ${held.owner?.account.username ?? "—"}`}
            supported={service.supported()}
            readonly={!held.owner || !["user", "admin"].includes(held.owner.account.role)}
            value={token()}
            status={service.status(held.source)}
            busy={service.busy(held.source)}
            error={service.error(held.source)}
            onInput={setToken}
            onSave={(remove) => {
              const value = token();
              void service
                .change(
                  held.source,
                  remove ? { action: "remove" } : { action: "save_token", token: value },
                )
                .then((saved) => {
                  if (saved && scope() === held) setToken("");
                });
            }}
            onEnabled={(enabled) =>
              void service.change(held.source, { action: "set_enabled", enabled })
            }
            onSync={() => void service.change(held.source, { action: "sync" })}
          />
        );
      }}
    </Show>
  );
}
