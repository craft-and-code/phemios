import { createUniqueId, For, Show, type JSX } from "solid-js";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import { RefreshButton } from "./RefreshButton";
import { locale, t } from "../i18n";
import {
  supportActivePlayback,
  type DatabaseStatus,
  type LibraryAnalysis,
  type supportCatalogue,
  type supportDiskUsage,
  type supportHostFacts,
  type supportPlayback,
  type supportReceiver,
} from "../library/support-report";
import { protocolNames } from "../network-audio/profiles";
import "./SystemStatusView.css";

const thermal = {
  nominal: "Nominal",
  fair: "Modéré",
  serious: "Élevé",
  critical: "Critique",
} as const;

function bytes(value: number) {
  return (
    new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(value / 2 ** 30) +
    " " +
    t("Gio")
  );
}

function VolumeUsage(props: { usage: NonNullable<ReturnType<typeof supportDiskUsage>> }) {
  const parts = () => [
    {
      key: "system",
      label: props.usage.libraryBytes === undefined ? "Espace occupé" : "Système et autres données",
      bytes: props.usage.systemAndOtherBytes ?? props.usage.usedBytes,
    },
    {
      key: "library",
      label: "CDthèque sur ce volume",
      bytes: props.usage.libraryBytes,
    },
    { key: "free", label: "Espace libre", bytes: props.usage.freeBytes },
  ];
  const percent = (value: number) => value / props.usage.capacityBytes;
  const pct = new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 1 });
  return (
    <figure class="system-volume">
      <div
        class="system-volume-chart"
        aria-hidden="true"
        style={{
          "--system-end": `${percent(props.usage.systemAndOtherBytes ?? props.usage.usedBytes) * 100}%`,
          "--used-end": `${percent(props.usage.usedBytes) * 100}%`,
        }}
      ></div>
      <table>
        <caption>{t("Volume de l’application")}</caption>
        <tbody>
          <For each={parts()}>
            {(part) => (
              <tr>
                <th scope="row">
                  <span
                    aria-hidden="true"
                    data-part={part.key}
                    hidden={part.bytes === undefined}
                  ></span>
                  {t(part.label)}
                </th>
                <td>
                  {part.bytes === undefined
                    ? t("Non mesurée")
                    : `${bytes(part.bytes)} · ${pct.format(percent(part.bytes))}`}
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <figcaption>
        {t(
          "CDthèque : estimation des dossiers surveillés sur ce volume. Les autres volumes et les serveurs distants sont exclus.",
        )}
      </figcaption>
    </figure>
  );
}

function Fact(props: { name: string; value: JSX.Element }) {
  return (
    <div class="product-version">
      <dt>{t(props.name)}</dt>
      <dd>{props.value ?? t("Indisponible")}</dd>
    </div>
  );
}

export function SystemStatusView(props: {
  host?: ReturnType<typeof supportHostFacts> | undefined;
  playback: ReturnType<typeof supportPlayback>;
  database?: DatabaseStatus | undefined;
  analysis?: LibraryAnalysis | undefined;
  libraryChecking?: boolean | undefined;
  radio: string;
  podcast: string;
  receiver?: ReturnType<typeof supportReceiver>;
  summary?: ReturnType<typeof supportCatalogue> | undefined;
  storage?: "sqlite" | "json" | "none" | undefined;
  refreshing: boolean;
  canRefresh: boolean;
  pending: boolean;
  onCancel: () => void;
  onRefresh: () => unknown;
  hostError?: string | undefined;
}) {
  const heading = createUniqueId();
  const reading = {
    idle: "À l’arrêt",
    connecting: "Connexion du flux audio…",
    playing: "Lecture",
    paused: "En pause",
    ended: "Fin de la sélection",
    error: "Lecture interrompue",
  } as const;
  const methods = {
    dsp: "DSP",
    "without-effects": "Sans DSP",
    "bit-perfect": "PCM entier",
    dop: "DSD via DoP",
    hqplayer: "HQPlayer",
  } as const;
  const qty = (value: number | undefined) => value?.toLocaleString(locale());
  const status = () =>
    supportActivePlayback(props.playback.status, props.radio, props.podcast, props.receiver);
  const sources = {
    music: "Musique",
    radio: "Radio",
    podcast: "Podcast",
    ...protocolNames,
  } as const;
  const databases = {
    responding: "Répond",
    not_loaded: "Catalogue non chargé",
    unavailable: "Indisponible",
  } as const;
  const analyses = {
    idle: "Au repos",
    queued: "En attente",
    scanning: "Scan en cours",
    analyzing: "Analyse en cours",
  } as const;
  const factState = (state: string | undefined) =>
    state ? t(state) : props.libraryChecking ? t("Vérification…") : t("Non vérifié");
  return (
    <section class="settings-card system-status" aria-labelledby={heading}>
      <div class="section-heading">
        <h2 id={heading}>{t("Système et lecture")}</h2>
        <Show when={props.canRefresh}>
          <RefreshButton
            label={t("Actualiser les informations système")}
            busy={props.refreshing}
            pending={props.pending}
            onCancel={props.onCancel}
            onRefresh={props.onRefresh}
          />
        </Show>
      </div>
      <div class="system-status-grid">
        <div>
          <h3>{t("Système")}</h3>
          <dl class="product-versions">
            <Fact
              name="Système"
              value={
                [
                  props.host?.os &&
                    { macos: "macOS", linux: "Linux", windows: "Windows" }[props.host.os],
                  props.host?.osVersion,
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
            />
            <Fact
              name="Processeur"
              value={
                [
                  props.host?.cpuModel ?? props.host?.architecture,
                  props.host?.logicalCpus && t("{0} cœurs logiques", props.host.logicalCpus),
                ]
                  .filter(Boolean)
                  .join(" · ") || undefined
              }
            />
            <Fact
              name="Mémoire vive"
              value={
                props.host?.memoryBytes === undefined ? undefined : bytes(props.host.memoryBytes)
              }
            />
            <Show when={!props.host?.diskUsage}>
              <Fact
                name="Espace libre du volume de l’application"
                value={
                  props.host?.freeBytes === undefined ? undefined : bytes(props.host.freeBytes)
                }
              />
            </Show>
          </dl>
          <Show when={props.host?.diskUsage}>{(usage) => <VolumeUsage usage={usage()} />}</Show>
          <div class="system-thermal" data-level={props.host?.thermalState}>
            <span class="system-thermal-icon">
              <Icon name="thermometer" />
            </span>
            <div>
              <strong>{t("État thermique")}</strong>
              <p>
                {props.host?.thermalState ? t(thermal[props.host.thermalState]) : t("Indisponible")}
              </p>
              <Show when={props.host?.thermalState}>
                <small class="muted">{t("Indicateur macOS, sans mesure en °C.")}</small>
              </Show>
            </div>
          </div>
        </div>
        <div>
          <h3>{t("Lecture")}</h3>
          <dl class="product-versions">
            <Fact
              name="État du lecteur"
              value={`${t(sources[status().kind])} · ${t(reading[status().status as keyof typeof reading] ?? "Indisponible")}`}
            />
            <Show when={status().kind === "music"}>
              <Fact
                name="Mode sélectionné"
                value={
                  props.playback.selectedPolicy
                    ? t(methods[props.playback.selectedPolicy])
                    : undefined
                }
              />
              <Fact
                name="Fréquence de sortie"
                value={
                  props.playback.sampleRate ? `${qty(props.playback.sampleRate)} Hz` : undefined
                }
              />
            </Show>
          </dl>
          <h3>{t("Catalogue Aède")}</h3>
          <dl class="product-versions">
            <Fact
              name="Base de données"
              value={factState(props.database && databases[props.database])}
            />
            <Fact
              name="Analyse de la bibliothèque"
              value={factState(props.analysis && analyses[props.analysis])}
            />
            <Fact
              name="Stockage du catalogue"
              value={
                props.storage === "sqlite"
                  ? "SQLite"
                  : props.storage === "json"
                    ? "JSON"
                    : undefined
              }
            />
            <Fact name="Pistes" value={qty(props.summary?.tracks)} />
            <Fact name="Albums" value={qty(props.summary?.releases)} />
            <Fact name="Artistes" value={qty(props.summary?.artists)} />
          </dl>
        </div>
      </div>
      <Feedback error persistent message={props.hostError ?? ""} />
    </section>
  );
}
