import { batch, createSignal, splitProps } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { requestAede, searchRadio } from "../platform/desktop";
import { parseAccountRadioFavourites, type RadioFavouriteOwner } from "../radio/account-favourites";
import { parseStations, type Station } from "../radio/directory";
import { loadRadioLogo } from "../radio/logo-provider";
import { RadioQueuePickerView } from "./RadioQueuePickerView";
/** Explicit public discovery feeds the existing mixed queue; it never starts a station. */
export function RadioQueuePicker(props: {
  embedded?: boolean;
  owner: RadioFavouriteOwner | undefined;
  disabled: boolean;
  isAdded?: ((station: Station) => boolean) | undefined;
  onAppend: (station: Station) => Promise<number>;
  onClose?: (() => void) | undefined;
}) {
  const [account, view] = splitProps(props, ["owner"]);
  const favourites = createDiagnosticRead(
    () => account.owner ?? false,
    async ({ source, session }) =>
      parseAccountRadioFavourites(
        await requestAede("/api/me/v1/preferences", {}, "GET", null, source, session),
      ),
  );
  const [query, setQuery] = createSignal(""),
    [submitted, setSubmitted] = createSignal<{ query: string }>(),
    [offset, setOffset] = createSignal(0);
  const read = createDiagnosticRead(
    () =>
      submitted() ? { query: submitted()!.query, offset: offset(), request: submitted() } : false,
    async (held) => parseStations(await searchRadio(held.query, "", "", held.offset, true)),
  );
  const search = () => {
    batch(() => {
      setOffset(0);
      setSubmitted({ query: query().trim() });
    });
  };
  const showFavourites = () => !submitted();
  return (
    <RadioQueuePickerView
      {...view}
      scope={account.owner?.session}
      query={query()}
      onQuery={(value) => {
        batch(() => {
          setQuery(value);
          if (!value.trim()) {
            setSubmitted(undefined);
            setOffset(0);
          }
        });
      }}
      onSearch={search}
      loading={read.loading()}
      error={showFavourites() ? favourites.error() : read.error()}
      result={
        showFavourites() ? { stations: favourites.current() ?? [], more: false } : read.current()
      }
      favourites={showFavourites()}
      favouritesLoading={showFavourites() && favourites.loading()}
      offset={offset()}
      onOffset={setOffset}
      loadLogo={loadRadioLogo}
    />
  );
}
