import { Feedback } from "../components/Feedback";
import type { PcmRelay } from "../library/media-pcm";
import { For, Show, batch, createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { QobuzAccountControls } from "../components/QobuzAccountControls";
import type { QobuzAccount } from "../platform/desktop";
import { TidalEntitlements } from "../components/TidalEntitlements";
import { TidalAlbumPlayer } from "../components/TidalAlbumPlayer";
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
  qobuz?: QobuzAccount | undefined;
  qobuzUnavailable?: string | undefined;
  testTidal?: TidalTest | undefined;
  tidalLibrary?: TidalLibrary | undefined;
  tidalUnavailable?: string | undefined;
  tidalCatalogue?: boolean | undefined;
  tidalAlbum?: string | undefined;
  onNavigate?: ((hash: string) => void) | undefined;
  audioActive?: boolean | undefined;
  capture?: PcmRelay | undefined;
  beforePlayerOpen?: ((current: () => boolean) => Promise<void>) | undefined;
  suspendPlayer?: boolean | undefined;
}) {
  const [selected, setSelected] = createSignal<Service["id"]>();
  const [dialog, setDialog] = createSignal<Service>();
  const [resumeRightsCheck, setResumeRightsCheck] = createSignal<() => void>();
  const [section, setSection] = createSignal(savedTidalAlbums);
  const [openedSections, setOpenedSections] = createSignal<TidalRequest[]>([savedTidalAlbums]);
  const contentId = createUniqueId();
  const [tidalVerified, setTidalVerified] = createSignal(false);
  const [tidalClientId, setTidalClientId] = createSignal(
    props.tidalLibrary?.rememberedClientId?.() ?? "",
  );
  let editedClientId = false;
  const [tidalConnected, setTidalConnected] = createSignal(false);
  const [tidalRevision, setTidalRevision] = createSignal(1);
  const [checkingAlbums, setCheckingAlbums] = createSignal(
    Boolean(props.tidalLibrary && !props.tidalLibrary.status),
  );
  const [disconnecting, setDisconnecting] = createSignal(false);
  const [error, setError] = createSignal<string>();
  let tidalConnectButton: HTMLButtonElement | undefined;
  let tidalDisconnectButton: HTMLButtonElement | undefined;
  let alive = true;
  onCleanup(() => (alive = false));
  let checkingStatus = false;
  onMount(() => void checkStatus());
  async function checkStatus() {
    const status = props.tidalLibrary?.status;
    if (!status || checkingStatus) return;
    checkingStatus = true;
    const revision = tidalRevision();
    try {
      const current = await status();
      if (alive && revision === tidalRevision() && !disconnecting()) {
        batch(() => {
          const clientId = current.clientId;
          if (clientId && !editedClientId) setTidalClientId(clientId);
          if (current.connected) {
            if (!tidalConnected()) setCheckingAlbums(true);
          } else connected(false);
          if (current.reconnect)
            setError(t("La session TIDAL a expiré. Reconnectez votre compte."));
        });
      }
    } catch (cause) {
      if (alive && revision === tidalRevision() && !disconnecting())
        setError(
          cause instanceof Error ? cause.message : t("Impossible de vérifier la connexion TIDAL."),
        );
    } finally {
      checkingStatus = false;
    }
  }

  function openSection(request: TidalRequest) {
    if (!openedSections().includes(request)) setOpenedSections([...openedSections(), request]);
    setSection(request);
    if (props.tidalAlbum) props.onNavigate?.("#/streaming");
  }
  function connected(value: boolean) {
    batch(() => {
      setTidalConnected(value);
      setCheckingAlbums(false);
      if (value) setSelected("tidal");
      else {
        setSelected(undefined);
        setTidalVerified(false);
        setSection(savedTidalAlbums);
        setOpenedSections([savedTidalAlbums]);
        if (props.tidalAlbum) props.onNavigate?.("#/streaming");
      }
    });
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
      }
    } catch (cause) {
      if (alive)
        setError(cause instanceof Error ? cause.message : t("La déconnexion TIDAL a échoué."));
    } finally {
      if (alive) {
        setDisconnecting(false);
        if (document.activeElement === document.body || document.activeElement === button) {
          const action = tidalConnected() ? button : tidalConnectButton;
          action?.focus({ preventScroll: true });
        }
      }
    }
  }

  function closeDialog() {
    const retry = resumeRightsCheck();
    const focusDisconnect = !retry && dialog()?.id === "tidal" && tidalConnected();
    setDialog(undefined);
    setResumeRightsCheck(undefined);
    if (retry && tidalVerified()) retry();
    if (focusDisconnect) tidalDisconnectButton?.focus({ preventScroll: true });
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
                      onClick={() => {
                        setSelected(service.id);
                        if (props.tidalAlbum) props.onNavigate?.("#/streaming");
                      }}
                    >
                      {brand()}
                    </button>
                  </Show>
                </h2>
                <Show
                  when={service.id === "qobuz" && props.qobuz}
                  keyed
                  fallback={
                    <>
                      <p>
                        {service.id === "qobuz" && !props.qobuzUnavailable
                          ? "Coming Soon"
                          : t(
                              selectable()
                                ? "Compte connecté"
                                : service.id === "tidal" && tidalVerified()
                                  ? "Connexion vérifiée"
                                  : "Non configuré",
                            )}
                      </p>
                      <Show
                        when={
                          service.id === "tidal" ? props.tidalUnavailable : props.qobuzUnavailable
                        }
                      >
                        {(reason) => <p class="muted">{reason()}</p>}
                      </Show>
                      <div class="streaming-service-actions">
                        <ActionButton
                          type="button"
                          ref={(button) => {
                            if (service.id === "tidal") tidalConnectButton = button;
                          }}
                          disabled={
                            service.id === "tidal"
                              ? tidalConnected() ||
                                Boolean(props.tidalUnavailable) ||
                                disconnecting()
                              : Boolean(props.qobuzUnavailable)
                          }
                          onClick={() => setDialog(service)}
                        >
                          {service.id === "tidal"
                            ? t("Connexion")
                            : t("Connexion à {0}", service.name)}
                        </ActionButton>
                        <Show when={service.id === "tidal"}>
                          <ActionButton
                            type="button"
                            ref={(button) => {
                              tidalDisconnectButton = button;
                            }}
                            disabled={!props.tidalLibrary || !tidalConnected() || disconnecting()}
                            busy={disconnecting()}
                            onClick={(event) => void disconnect(event.currentTarget)}
                          >
                            {t("Déconnexion")}
                          </ActionButton>
                        </Show>
                      </div>
                      <Show when={selectable() && props.tidalLibrary?.entitlements} keyed>
                        {(read) => (
                          <TidalEntitlements
                            read={read}
                            disabled={disconnecting()}
                            onSessionMissing={() => void checkStatus()}
                            onConsent={(retry) => {
                              setResumeRightsCheck(() => retry);
                              setTidalVerified(false);
                              setDialog(service);
                            }}
                          />
                        )}
                      </Show>
                      <Show when={service.id === "tidal" && error()}>
                        {(message) => <Feedback error message={message()} />}
                      </Show>
                    </>
                  }
                >
                  {(account) => <QobuzAccountControls account={account} />}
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
                      aria-pressed={!props.tidalAlbum && tab.request === section()}
                      onClick={() => openSection(tab.request)}
                    >
                      {t(tab.label)}
                    </button>
                  )}
                </For>
              </div>
            </Show>
            <Show when={tidalConnected() && props.tidalAlbum} keyed>
              {(id) => (
                <TidalAlbumPlayer
                  id={id}
                  audioActive={props.audioActive}
                  capture={props.capture}
                  beforeOpen={props.beforePlayerOpen}
                  suspended={props.suspendPlayer}
                  onBack={() => props.onNavigate?.("#/streaming")}
                />
              )}
            </Show>
            <Show when={tidalConnected() || checkingAlbums()}>
              <Show when={tidalRevision()} keyed>
                {(_revision) => (
                  <For each={openedSections()}>
                    {(request) => (
                      <div
                        hidden={
                          Boolean(props.tidalAlbum && tidalConnected()) || request !== section()
                        }
                      >
                        <TidalAlbums
                          service={service}
                          request={request}
                          onNavigate={props.onNavigate}
                          onReadError={() => void checkStatus()}
                          onConnected={(value) => {
                            if (!value || checkingAlbums()) connected(value);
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
            rightsConsent={Boolean(resumeRightsCheck())}
            persistent={service().id === "tidal" && Boolean(props.tidalLibrary)}
            clientId={tidalClientId()}
            verified={tidalVerified()}
            onClientId={(value) => {
              editedClientId = true;
              setTidalClientId(value);
              setTidalVerified(false);
            }}
            onVerified={verified}
            onClose={closeDialog}
          />
        )}
      </Show>
    </section>
  );
}
function StreamingDialog(props: {
  service: Service;
  rightsConsent: boolean;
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
        <h2 id={heading}>
          {props.rightsConsent
            ? t("Autoriser la vérification des droits")
            : t("Connexion à {0}", props.service.name)}
        </h2>
        <Show
          when={props.testTidal}
          fallback={
            <>
              <p id={`${heading}-availability`}>
                {props.service.id === "qobuz"
                  ? "Coming Soon"
                  : t(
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
              rightsConsent={props.rightsConsent}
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
