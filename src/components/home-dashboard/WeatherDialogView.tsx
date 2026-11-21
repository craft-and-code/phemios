import { IconButton } from "../../../packages/ui/IconButton";
import { SearchInput } from "../SearchField";
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import { Feedback } from "../Feedback";
import { t } from "../../i18n";
import type { HomeWeatherLocation } from "../../home/weather-location";
import "../HomeWeatherDialog.css";
/** Public services can be replaced in pure component stories; profile persistence remains in the host. */
export interface HomeWeatherDialogViewProps {
  open: boolean;
  identity: unknown;
  current?: HomeWeatherLocation | undefined;
  busy?: boolean | undefined;
  error?: string | undefined;
  onChoose: (location: HomeWeatherLocation) => void;
  onClose: () => void;
  services: {
    search: (query: string, signal?: AbortSignal) => Promise<HomeWeatherLocation[]>;
    locate: (signal?: AbortSignal) => Promise<HomeWeatherLocation>;
  };
}
function WeatherDialogBody(props: HomeWeatherDialogViewProps) {
  const [query, setQuery] = createSignal(""),
    [rows, setRows] = createSignal<HomeWeatherLocation[]>([]),
    [pending, setPending] = createSignal<"" | "search" | "locate">(""),
    [error, setError] = createSignal(""),
    [searched, setSearched] = createSignal(false);
  const id = createUniqueId();
  let dialog!: HTMLDialogElement,
    field!: HTMLInputElement,
    controller: AbortController | undefined,
    serial = 0,
    disposed = false;
  function retire() {
    serial++;
    controller?.abort();
    controller = undefined;
    setPending("");
  }
  createEffect(() => {
    void props.identity;
    retire();
    setQuery("");
    setRows([]);
    setError("");
    setSearched(false);
  });
  onMount(() => {
    dialog.showModal();
    field.focus();
  });
  onCleanup(() => {
    disposed = true;
    retire();
    dialog.close();
  });
  async function request(kind: "search" | "locate") {
    if (pending() || props.busy) return;
    retire();
    const held = props.identity,
      ticket = serial,
      input = new AbortController();
    controller = input;
    const current = () =>
      !disposed &&
      props.open &&
      held === props.identity &&
      ticket === serial &&
      !input.signal.aborted;
    setPending(kind);
    setError("");
    setRows([]);
    setSearched(false);
    try {
      if (kind === "search") {
        const answer = await props.services.search(query(), input.signal);
        if (current()) {
          setRows(answer);
          setSearched(true);
        }
      } else {
        const answer = await props.services.locate(input.signal);
        if (current()) props.onChoose(answer);
      }
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) {
        setPending("");
        controller = undefined;
      }
    }
  }
  return (
    <dialog
      ref={(element) => {
        dialog = element;
      }}
      class="confirmation-dialog home-weather-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        props.onClose();
      }}
    >
      <header class="home-weather-dialog-heading">
        <h2 id={`${id}-title`}>{t("Météo de mon accueil")}</h2>
        <IconButton
          type="button"
          class="icon-button quiet"
          label={t("Fermer")}
          onClick={props.onClose}
          icon={<Icon name="close" />}
        />
      </header>
      <p class="muted">
        {t(
          "Choisissez une ville. Votre position n’est demandée que si vous cliquez sur Ma position.",
        )}
      </p>
      <Show when={props.current}>
        <p class="home-weather-current">{t("Ville actuelle : {0}", props.current!.name)}</p>
      </Show>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void request("search");
        }}
      >
        <label for={`${id}-city`}>{t("Ville ou code postal")}</label>
        <div class="home-weather-search">
          <SearchInput
            ref={(element) => {
              field = element;
            }}
            id={`${id}-city`}

            value={query()}
            minlength="3"
            maxlength="120"
            required

            placeholder={t("Au moins trois caractères")}
            disabled={props.busy}
            onInput={(event) => {
              retire();
              setQuery(event.currentTarget.value);
              setRows([]);
              setError("");
              setSearched(false);
            }}
          />
          <Button
            type="submit"
            icon={<Icon name="search" />}
            busy={pending() === "search"}
            disabled={!!pending() || props.busy || query().trim().length < 3}
          >
            {t("Rechercher")}
          </Button>
        </div>
      </form>
      <Button
        icon={<Icon name="globe" />}
        busy={pending() === "locate"}
        disabled={!!pending() || props.busy}
        onClick={() => void request("locate")}
      >
        {t("Ma position")}
      </Button>
      <Feedback error persistent message={error() || props.error || ""} />
      <Show when={searched() && !rows().length}>
        <p class="notice">{t("Aucune ville trouvée. Précisez le pays ou la région.")}</p>
      </Show>
      <Show when={rows().length}>
        <ul class="home-weather-results">
          <For each={rows()}>
            {(row) => {
              const held = props.identity;
              return (
                <li>
                  <button
                    type="button"
                    disabled={!!pending() || props.busy}
                    onClick={() => {
                      if (held === props.identity && props.open && !pending() && !props.busy)
                        props.onChoose(row);
                    }}
                  >
                    <Icon name="globe" />
                    <span>{row.name}</span>
                    <Icon name="forward" />
                  </button>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
      <p class="home-weather-attribution">
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
          Open-Meteo
        </a>{" "}
        ·{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">
          GeoNames
        </a>
      </p>
    </dialog>
  );
}
/** The native dialog top layer stays above navigation; closing or replacing the owner retires pending public reads. */
export function HomeWeatherDialogView(props: HomeWeatherDialogViewProps) {
  return (
    <Show when={props.open}>
      <Portal>
        <WeatherDialogBody {...props} />
      </Portal>
    </Show>
  );
}
