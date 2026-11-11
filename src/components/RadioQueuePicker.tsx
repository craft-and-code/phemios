import { createSignal } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { searchRadio } from "../platform/desktop";
import { parseStations, type Station } from "../radio/directory";
import { loadRadioLogo } from "../radio/logo-provider";
import { RadioQueuePickerView } from "./RadioQueuePickerView";
/** Explicit public discovery feeds the existing mixed queue; it never starts a station. */
export function RadioQueuePicker(props: {
  embedded?: boolean;
  scope: object | undefined;
  disabled: boolean;
  onAppend: (station: Station) => Promise<number>;
  onClose?: (() => void) | undefined;
}) {
  const [query, setQuery] = createSignal(""),
    [submitted, setSubmitted] = createSignal<{ query: string }>(),
    [offset, setOffset] = createSignal(0);
  const read = createDiagnosticRead(
    () =>
      submitted() ? { query: submitted()!.query, offset: offset(), request: submitted() } : false,
    async (held) => parseStations(await searchRadio(held.query, "", "", held.offset, true)),
  );
  const search = () => {
    setOffset(0);
    setSubmitted({ query: query().trim() });
  };
  return (
    <RadioQueuePickerView
      {...props}
      query={query()}
      onQuery={setQuery}
      onSearch={search}
      loading={read.loading()}
      error={read.error()}
      result={read.current()}
      offset={offset()}
      onOffset={setOffset}
      loadLogo={loadRadioLogo}
    />
  );
}
