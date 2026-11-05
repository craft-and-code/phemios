import { For, Show, createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { ActionButton } from "../components/ActionButton";
import { Icon } from "../components/Icon";
import { t } from "../i18n";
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
/** Entry points are explicit about unavailable provider access; no credentials are collected. */
export function StreamingPage() {
  const [selected, setSelected] = createSignal<Service>();
  return (
    <section class="page result-page streaming-page">
      <h1>{t("Streaming")}</h1>
      <p class="muted">{t("Retrouvez ici les services de musique en ligne.")}</p>
      <div class="streaming-services">
        <For each={services}>
          {(service) => (
            <section class="settings-card">
              <h2 class="streaming-service-brand">
                <img
                  class={`streaming-service-logo streaming-service-logo-${service.id}`}
                  src={service.logo}
                  alt={service.name}
                  width={service.width}
                  height={service.height}
                />
              </h2>
              <p>{t("Non configuré")}</p>
              <ActionButton icon="streaming" onClick={() => setSelected(service)}>
                {t("Connexion à {0}", service.name)}
              </ActionButton>
            </section>
          )}
        </For>
      </div>
      <Show when={selected()}>
        {(service) => (
          <StreamingDialog service={service()} onClose={() => setSelected(undefined)} />
        )}
      </Show>
    </section>
  );
}
function StreamingDialog(props: { service: Service; onClose: () => void }) {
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
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            props.onClose();
          }
        }}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <h2 id={heading}>{t("Connexion à {0}", props.service.name)}</h2>
        <p role="status">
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
          {t("Informations officielles de {0}", props.service.name)} <Icon name="external" />
        </a>
        <div class="confirmation-actions">
          <ActionButton onClick={props.onClose}>{t("Fermer")}</ActionButton>
        </div>
      </dialog>
    </Portal>
  );
}
