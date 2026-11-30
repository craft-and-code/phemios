import { createSignal } from "solid-js";
import type { createOutputProfiles } from "../../../src/library/output-profiles";
/** Memory-only controller for the production presenters; never reads native/account storage. */
export function outputProfilesFixture(): ReturnType<typeof createOutputProfiles> {
  const [selected, setSelected] = createSignal("headphones"),
    [modified, setModified] = createSignal(true),
    [remembered, setRemembered] = createSignal(false);
  const [entries, setEntries] = createSignal([
    { id: "headphones", name: "Casque du bureau", readonly: false },
    { id: "speakers", name: "Enceintes du bureau", readonly: false },
  ]);
  return {
    selected,
    entries,
    busy: () => false,
    mutating: () => false,
    error: () => "",
    modified,
    remembered,
    writable: () => true,
    name: () => entries().find((p) => p.id === selected())?.name ?? "",
    reload: () => {},
    refresh: async () => true,
    apply: async (id) => {
      setSelected(id);
      setModified(false);
      return true;
    },
    remember: async (enabled) => {
      setRemembered(enabled);
      return true;
    },
    save: async (name, replace = false) => {
      if (!replace) {
        const id = `new-${entries().length}`;
        setEntries((v) => [...v, { id, name, readonly: false }]);
        setSelected(id);
      }
      setModified(false);
      return true;
    },
    recall: () => undefined,
    rememberOutput: () => {},
    last: () => undefined,
  };
}
