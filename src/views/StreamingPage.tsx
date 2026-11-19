import { For, Show, batch, createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { StickyHeader } from "../components/StickyHeader";
import { ActionButton } from "../components/ActionButton";
import { t } from "../i18n";
import { TidalConnection, type TidalTest } from "../components/TidalConnection";
import {
  TidalAlbums,
  savedTidalAlbums,
  type TidalLibrary,
  type TidalRequest,
} from "../components/TidalAlbums";
import qobuzLogo from "../assets/streaming/qobuz.png";
import tidalLogo from "../assets/streaming/tidal.png";
const services = [
  {
    id: "qobuz",
    name: "Qobuz",
    logo: qobuzLogo,
    width: 735,
    height: 292,
    documentation: "https://www.qobuz.com/fr-fr/page/annonceurs-partenariats",
  },
  {
    id: "tidal",
    name: "TIDAL",
    logo: tidalLogo,
    width: 753,
    height: 100,
    documentation: "https://developer.tidal.com/",
  },
] as const;
type Service = (typeof services)[number];
const tidalSections = [
  { request: savedTidalAlbums, label: "Albums" },
  { request: { kind: "discovery" }, label: "Recommandations" },
  { request: { kind: "playlists" }, label: "Listes" },
] satisfies { request: TidalRequest; label: string }[];
/** Explicit streaming provider actions, with a native TIDAL consent test when available. */
export function StreamingPage(props: {
  testTidal?: TidalTest | undefined;
  tidalLibrary?: TidalLibrary | undefined;
  tidalUnavailable?: string | undefined;
  tidalCatalogue?: boolean | undefined;
}) {
  const knownConnection = Boolean(props.tidalLibrary?.cached?.(savedTidalAlbums));
  const [selected, setSelected] = createSignal<Service["id"] | undefined>(
    knownConnection ? "tidal" : undefined,
  );
  const [dialog, setDialog] = createSignal<Service>();
  const [section, setSection] = createSignal(savedTidalAlbums);
  const [openedSections, setOpenedSections] = createSignal<TidalRequest[]>([savedTidalAlbums]);
  const contentId = createUniqueId();
  const [tidalVerified, setTidalVerified] = createSignal(false);
  const [tidalClientId, setTidalClientId] = createSignal("");
  const [tidalConnected, setTidalConnected] = createSignal(knownConnection);
  const [tidalRevision, setTidalRevision] = createSignal(1);
  const [checkingLegacy, setCheckingLegacy] = createSignal(
    Boolean(props.tidalLibrary && !props.tidalLibrary.status && !knownConnection),
  );
  const [disconnecting, setDisconnecting] = createSignal(false);
  const [error, setError] = createSignal<string>();
  let tidalConnectButton: HTMLButtonElement | undefined;
  let alive = true;
  onCleanup(() => (alive = false));
  onMount(async () => {
    const status = props.tidalLibrary?.status;
    if (!status) return;
    const revision = tidalRevision();
    try {
      const current = await status();
      if (alive && revision === tidalRevision() && !disconnecting()) connected(current);
    } catch (cause) {
      if (alive && revision === tidalRevision() && !disconnecting())
        setError(
          cause instanceof Error ? cause.message : t("Impossible de vérifier la connexion TIDAL."),
        );
    }
  });

  function openSection(request: TidalRequest) {
    if (!openedSections().includes(request)) setOpenedSections([...openedSections(), request]);
    setSection(request);
  }
  function connected(value: boolean) {
    setCheckingLegacy(false);
    setTidalConnected(value);
    if (value) setSelected("tidal");
    else {
      setSelected(undefined);
      setTidalVerified(false);
      setSection(savedTidalAlbums);
      setOpenedSections([savedTidalAlbums]);
    }
  }

  async function disconnect(button: HTMLButtonElement) {
    if (!props.tidalLibrary || !tidalConnected() || disconnecting()) return;
    setDisconnecting(true);
    setError(undefined);
    try {
      await props.tidalLibrary.disconnect();
      if (alive) {
        batch(() => {
          connected(false);
          setTidalRevision((revision) => revision + 1);
        });
        if (document.activeElement === document.body || document.activeElement === button)
          tidalConnectButton?.focus({ preventScroll: true });
      }
    } catch (cause) {
      if (alive)
        setError(cause instanceof Error ? cause.message : t("La déconnexion TIDAL a échoué."));
    } finally {
      if (alive) setDisconnecting(false);
    }
  }
  function verified(value: boolean) {
    setTidalVerified(value);
    if (value && props.tidalLibrary) {
      batch(() => {
        setError(undefined);
        setSection(savedTidalAlbums);
        setOpenedSections([savedTidalAlbums]);
        setTidalRevision((revision) => revision + 1);
        connected(true);
      });
    }
  }
  return (
    <section class="page result-page streaming-page">
      <StickyHeader>
        <div class="page-heading">
          <span>{t("Retrouvez ici les services de musique en ligne.")}</span>
        </div>
      </StickyHeader>
      <div class="streaming-services">
        <For each={services}>
          {(service) => {
            const selectable = () => service.id === "tidal" && tidalConnected();
            const active = () => selected() === service.id;
            const brand = () => (
              <img
                class={`streaming-service-logo streaming-service-logo-${service.id}`}
                src={service.logo}
                alt={service.name}
                width={service.width}
                height={service.height}
              />
            );
            return (
              <section class="settings-card" classList={{ "streaming-service-selected": active() }}>
                <h2 class="streaming-service-brand">
                  <Show when={selectable()} fallback={brand()}>
                    <button
                      type="button"
                      class="streaming-select-service"
                      aria-pressed={active()}
                      aria-controls={contentId}
                      onClick={() => setSelected(service.id)}
                    >
                      {brand()}
                    </button>
                  </Show>
                </h2>
                <p>
                  {t(
                    selectable()
                      ? "Compte connecté"
                      : service.id === "tidal" && tidalVerified()
                        ? "Connexion vérifiée"
                        : "Non configuré",
                  )}
                </p>
                <Show when={service.id === "tidal" && props.tidalUnavailable}>
                  {(reason) => <p class="muted">{reason()}</p>}
                </Show>
                <div class="streaming-service-actions">
                  <ActionButton
                    type="button"
                    ref={(button) => {
                      if (service.id === "tidal") tidalConnectButton = button;
                    }}
                    disabled={
                      service.id === "tidal" && (Boolean(props.tidalUnavailable) || disconnecting())
                    }
                    onClick={() => setDialog(service)}
                  >
                    {selectable() ? t("Reconnecter TIDAL") : t("Connexion à {0}", service.name)}
                  </ActionButton>
                  <Show when={service.id === "tidal"}>
                    <ActionButton
                      type="button"
                      disabled={!tidalConnected() || disconnecting()}
                      busy={disconnecting()}
                      onClick={(event) => void disconnect(event.currentTarget)}
                    >
                      {t("Déconnecter TIDAL")}
                    </ActionButton>
                  </Show>
                </div>
                <Show when={service.id === "tidal" && error()}>
                  {(message) => (
                    <p class="feedback-error" role="alert">
                      {message()}
                    </p>
                  )}
                </Show>
              </section>
            );
          }}
        </For>
      </div>
      <Show when={props.tidalLibrary} keyed>
        {(service) => (
          <div id={contentId}>
            <Show when={selected() === "tidal" && props.tidalCatalogue && service.catalogue}>
              <div
                class="choice-chips streaming-content-tabs"
                role="group"
                aria-label={t("Contenu TIDAL")}
              >
                <For each={tidalSections}>
                  {(tab) => (
                    <button
                      type="button"
                      aria-pressed={tab.request === section()}
                      onClick={() => openSection(tab.request)}
                    >
                      {t(tab.label)}
                    </button>
                  )}
                </For>
              </div>
            </Show>
            <Show when={tidalConnected() || checkingLegacy()}>
              <Show when={tidalRevision()} keyed>
                {(_revision) => (
                  <For each={openedSections()}>
                    {(request) => (
                      <div hidden={request !== section()}>
                        <TidalAlbums
                          service={service}
                          request={request}
                          onConnected={(value) => {
                            if (!value || checkingLegacy()) connected(value);
                          }}
                        />
                      </div>
                    )}
                  </For>
                )}
              </Show>
            </Show>
          </div>
        )}
      </Show>
      <Show when={dialog()}>
        {(service) => (
          <StreamingDialog
            service={service()}
            testTidal={
              service().id === "tidal"
                ? (props.tidalLibrary?.connect ?? props.testTidal)
                : undefined
            }
            persistent={service().id === "tidal" && Boolean(props.tidalLibrary)}
            clientId={tidalClientId()}
            verified={tidalVerified()}
            onClientId={(value) => {
              setTidalClientId(value);
              setTidalVerified(false);
            }}
            onVerified={verified}
            onClose={() => setDialog(undefined)}
          />
        )}
      </Show>
    </section>
  );
}
function StreamingDialog(props: {
  service: Service;
  testTidal?: TidalTest | undefined;
  clientId: string;
  verified: boolean;
  persistent?: boolean | undefined;
  onClientId: (value: string) => void;
  onVerified: (verified: boolean) => void;
  onClose: () => void;
}) {
  let dialog!: HTMLDialogElement;
  const heading = createUniqueId();
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog"
        aria-labelledby={heading}
        aria-describedby={`${heading}-availability`}
        onClose={props.onClose}
      >
        <h2 id={heading}>{t("Connexion à {0}", props.service.name)}</h2>
        <Show
          when={props.testTidal}
          fallback={
            <>
              <p id={`${heading}-availability`}>
                {t(
                  "L’accès à {0} n’est pas encore configuré dans Aède. La connexion, la recherche et la lecture de ce service ne sont pas encore disponibles.",
                  props.service.name,
                )}
              </p>
              <p class="muted">
                {t(
                  "Votre abonnement ne suffit pas à activer l’intégration : l’application doit d’abord disposer d’un accès officiel au service. Aucun identifiant n’est demandé ni enregistré ici.",
                )}
              </p>
              <a href={props.service.documentation} target="_blank" rel="noopener noreferrer">
                {t("Informations officielles de {0}", props.service.name)}
              </a>
              <form method="dialog" class="confirmation-actions">
                <ActionButton type="submit" autofocus>
                  {t("Fermer")}
                </ActionButton>
              </form>
            </>
          }
        >
          {(test) => (
            <TidalConnection
              descriptionId={heading + "-availability"}
              clientId={props.clientId}
              verified={props.verified}
              persistent={props.persistent}
              test={test()}
              onClientId={props.onClientId}
              onVerified={props.onVerified}
              onClose={() => dialog.close()}
            />
          )}
        </Show>
      </dialog>
    </Portal>
  );
}
