import { createResource, createSignal } from "solid-js";
import { configureConcerts, configureTicketmaster, isNative } from "../platform/desktop";
import { t } from "../i18n";
import { Feedback } from "../components/Feedback";
import { JamBaseSettingsView } from "../components/JamBaseSettingsView";
import type { ConcertConfig } from "../concerts/config";
import { canRemoveConcertKey } from "../library/concert-config";
/** Retained keys and quota are native-only; opening settings performs no provider request. */
export function SettingsJamBase(props: { provider?: "Ticketmaster" }) {
  const ticketmaster = props.provider === "Ticketmaster";
  const configure = async (
    key?: string | null,
    remove?: boolean,
  ): Promise<{ ready: boolean; budget?: ConcertConfig }> => {
    if (ticketmaster) return configureTicketmaster(key, remove);
    const budget = await configureConcerts(key, remove);
    return { ready: budget.ready, budget };
  };
  const [key, setKey] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal("");
  const [configuration, { refetch }] = createResource(async () => {
    try {
      return { status: isNative() ? await configure() : undefined, error: "" };
    } catch (failure) {
      return { status: undefined, error: String(failure) };
    }
  });
  const configured = () => configuration()?.status;
  const budget = () => configured()?.budget;
  async function save(remove: boolean) {
    if (busy()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await configure(remove ? null : key(), remove);
      setKey("");
      await refetch();
      setMessage(t("Configuration enregistrée sur cet appareil."));
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <JamBaseSettingsView
        provider={ticketmaster ? "Ticketmaster" : "JamBase"}
        status={budget()}
        ticketmaster={ticketmaster ? configured() : undefined}
        key={key()}
        busy={busy() || configuration.loading}
        native={isNative()}
        removable={
          ticketmaster
            ? isNative() && !busy() && (!!configured()?.ready || !!configuration()?.error)
            : canRemoveConcertKey(
                isNative(),
                busy(),
                configuration()?.error
                  ? { ready: false, error: String(configuration()?.error) }
                  : budget(),
              )
        }
        onKey={setKey}
        onSave={(remove) => void save(remove)}
      />
      <Feedback message={message()} />
      <Feedback error message={error() || String(configuration()?.error ?? "")} />
    </>
  );
}
