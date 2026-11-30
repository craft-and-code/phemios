import { For, Show, onCleanup, onMount, type JSX } from "solid-js";
import { t } from "../i18n";
import { severityLabels } from "../library/doctor";
import { numberLabel } from "../library/statistics";
import { DoctorCardArt, type DoctorTopic } from "./DoctorCardArt";
import { Icon } from "./Icon";

type Coverage = { credited: number; total: number };
/** The overview only presents existing summaries; report routes retain all operations. */
export function DoctorOverviewView(props: {
  admin: boolean;
  notice?: JSX.Element;
  health?: Record<"error" | "warning" | "info", number> | undefined;
  credits?: { recordings: Coverage; editions: Coverage } | undefined;
  healthFeedback?: JSX.Element;
  creditsFeedback?: JSX.Element;
}) {
  let root!: HTMLDivElement, scroller!: HTMLDivElement;
  let observer: IntersectionObserver | undefined;
  onMount(() => {
    const visibility = () => {
      root.dataset.animate = String(!document.hidden);
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          (entry.target as HTMLElement).dataset.visible = String(entry.isIntersecting);
      },
      { root: scroller },
    );
    for (const card of root.querySelectorAll(".doctor-overview-card")) observer.observe(card);
    onCleanup(() => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", visibility);
    });
  });
  const cards: { topic: DoctorTopic; title: string; description: string; admin?: boolean }[] = [
    {
      topic: "health",
      title: "État de la bibliothèque",
      description:
        "Consultez les problèmes détectés, les fichiers à vérifier et les analyses en attente.",
    },
    {
      topic: "artwork",
      title: "Visuels de la bibliothèque",
      description:
        "Repérez les logos, photos, bannières et arrière-plans manquants dans la bibliothèque.",
    },
    {
      topic: "credits",
      title: "Couverture des crédits",
      description:
        "Vérifiez les crédits d’enregistrement et d’édition dans la bibliothèque sélectionnée.",
    },
    {
      topic: "integrity",
      title: "Intégrité des fichiers",
      description:
        "Conservez les références SHA-256 et retrouvez les fichiers modifiés, absents ou illisibles.",
      admin: true,
    },
    {
      topic: "duplicates",
      title: "Doublons de la bibliothèque",
      description:
        "Distinguez fichiers identiques, audio PCM identique et empreintes acoustiques communes.",
      admin: true,
    },
    {
      topic: "reattachments",
      title: "Données à réassocier",
      description:
        "Retrouvez les données personnelles dont le fichier ou la fiche a disparu, puis choisissez explicitement leur destination.",
    },
    {
      topic: "playback",
      title: "Lecture et connexions",
      description:
        "Vérifiez la connexion à Aède, le parcours audio, les tampons et les derniers refus techniques.",
    },
    {
      topic: "dsp",
      title: "DSP et chaîne audio",
      description:
        "Observez le flux ouvert, les traitements 64 bits, les tampons et les mesures avancées du DSP.",
    },
    {
      topic: "application",
      title: "État de l’application",
      description:
        "Consultez les versions, la dernière synchronisation et les journaux de Phémios.",
    },
  ];
  return (
    <div
      class="doctor-overview"
      ref={(element) => {
        root = element;
      }}
    >
      <h1 class="page-title">{t("Diagnostic")}</h1>
      {props.notice}
      <div
        class="doctor-overview-scroll"
        ref={(element) => {
          scroller = element;
        }}
        tabindex="0"
        aria-label={t("Diagnostic")}
      >
        <div class="doctor-overview-grid">
          <For each={cards.filter((card) => !card.admin || props.admin)}>
            {(card) => (
              <section
                class="doctor-overview-card"
                aria-label={t(card.title)}
                ref={(element) => {
                  observer?.observe(element);
                  onCleanup(() => observer?.unobserve(element));
                }}
              >
                <DoctorCardArt topic={card.topic} />
                <div class="doctor-card-content">
                  <h2>{t(card.title)}</h2>
                  <p>{t(card.description)}</p>
                  <Show when={card.topic === "health"}>
                    <Show when={props.health}>
                      {(health) => (
                        <dl>
                          <For each={["error", "warning", "info"] as const}>
                            {(severity) => (
                              <div>
                                <dt>{t(severityLabels[severity])}</dt>
                                <dd>{numberLabel(health()[severity])}</dd>
                              </div>
                            )}
                          </For>
                        </dl>
                      )}
                    </Show>
                    {props.healthFeedback}
                  </Show>
                  <Show when={card.topic === "credits"}>
                    <Show when={props.credits}>
                      {(credits) => (
                        <dl>
                          <For each={["recordings", "editions"] as const}>
                            {(kind) => (
                              <div>
                                <dt>
                                  {t(
                                    kind === "recordings"
                                      ? "Enregistrements avec crédits"
                                      : "Éditions avec crédits",
                                  )}
                                </dt>
                                <dd>
                                  {numberLabel(credits()[kind].credited)} /{" "}
                                  {numberLabel(credits()[kind].total)}
                                </dd>
                              </div>
                            )}
                          </For>
                        </dl>
                      )}
                    </Show>
                    {props.creditsFeedback}
                  </Show>
                </div>
                <a
                  class="doctor-card-open"
                  href={`#/doctor/${card.topic}`}
                  aria-label={`${t("Voir le rapport")} · ${t(card.title)}`}
                >
                  {t("Voir le rapport")}
                  <Icon name="chevron-right" />
                </a>
              </section>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
