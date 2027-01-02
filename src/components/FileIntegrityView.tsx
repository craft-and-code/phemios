import { createRenderEffect, For, Show, type JSX } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { FilePathView } from "./FilePathView";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Pagination } from "./Pagination";
import { t, locale } from "../i18n";
import { musicEntityLink } from "../library/music-entity";
import {
  integrityLabels,
  type IntegrityFile,
  type IntegrityPage,
  type IntegrityMode,
  type DuplicatePage,
  type DuplicateKind,
} from "../library/file-integrity";
import "./FileIntegrity.css";
const date = (n: number) => new Date(n * 1000).toLocaleString(locale());
type FilePathSlot = ((file: IntegrityFile) => JSX.Element) | undefined;
function FileEvidence(props: {
  file: IntegrityFile;
  kind?: DuplicateKind;
  filePath: FilePathSlot;
}) {
  return (
    <div class="file-evidence">
      <div>
        <Show when={props.file.reference} fallback={<strong>{props.file.title}</strong>}>
          {(ref) => <a href={musicEntityLink(ref())}>{props.file.title}</a>}
        </Show>
        {props.filePath?.(props.file) ?? <FilePathView path={props.file.path} />}
      </div>
      <div class="file-evidence-state">
        <Show
          when={props.kind === "acoustic"}
          fallback={
            <>
              <strong>{t(integrityLabels[props.file.last?.status ?? "pending"])}</strong>
              <Show when={props.file.last}>
                {(last) => (
                  <>
                    <small>{date(last().at)}</small>
                    <Show when={!props.file.current}>
                      <small>{t("Observation périmée ou source indisponible")}</small>
                    </Show>
                    <Show when={last().pcm_status === "unsupported"}>
                      <small>{t("Comparaison PCM non prise en charge")}</small>
                    </Show>
                    <Show when={last().pcm_status === "error"}>
                      <small>{t("Échec de la comparaison PCM")}</small>
                    </Show>
                  </>
                )}
              </Show>
            </>
          }
        >
          <strong>{t("Empreinte acoustique conservée")}</strong>
          <small>{t("Actualité de l’empreinte non vérifiée")}</small>
        </Show>
      </div>
      <Show when={props.kind !== "acoustic" && props.file.reference_digest}>
        <details>
          <summary>{t("Référence SHA-256 conservée")}</summary>
          <code>{props.file.reference_digest?.sha256}</code>
          <Show when={props.file.reference_at}>
            <small>{date(props.file.reference_at!)}</small>
          </Show>
        </details>
      </Show>
    </div>
  );
}
/** Engine-owned dated evidence, never a browser-generated integrity verdict. */
export function FileIntegrityView(props: {
  page?: IntegrityPage | undefined;
  /** The host adds the system action; without it the path is plain text. */
  filePath?: FilePathSlot;
  status: string;
  audio: boolean;
  busy: boolean;
  progress?: { done: number; total: number } | undefined;
  running?: boolean;
  refresh: JSX.Element;
  onStatus: (s: string) => void;
  onAudio: (a: boolean) => void;
  onStart: (mode: IntegrityMode) => unknown;
  onCancel: () => unknown;
  onOffset: (n: number) => void;
}) {
  return (
    <div class="doctor-report-stack file-integrity">
      <p class="muted">
        {t(
          "Aède calcule une empreinte SHA-256 de chaque fichier et conserve la première comme référence. Cette première mesure ne permet pas de savoir si le fichier était déjà abîmé.",
        )}
      </p>
      <div class="doctor-report-toolbar file-integrity-toolbar">
        <ActionButton
          icon="integrity"
          disabled={props.busy || !props.page?.library_total}
          onClick={() => props.onStart("missing")}
        >
          {t("Créer les références manquantes")}
        </ActionButton>
        <ActionButton
          icon="refresh"
          disabled={props.busy || !props.page?.library_total}
          onClick={() => props.onStart("all")}
        >
          {t("Vérifier tous les fichiers")}
        </ActionButton>
        <Show
          when={
            props.page?.last_run &&
            (props.page.last_run.cancelled || props.page.last_run.finished_at === null)
          }
        >
          <ActionButton disabled={props.busy} onClick={() => props.onStart("resume")}>
            {t("Reprendre le contrôle")}
          </ActionButton>
        </Show>
        {props.refresh}
      </div>
      <p class="muted">
        {t(
          "Créer les références manquantes saute les fichiers déjà référencés. Vérifier tous les fichiers relit chaque fichier, compare son empreinte à la référence ou crée celle qui manque. Une différence ne remplace jamais la référence.",
        )}
      </p>
      <CheckboxRow
        checked={props.audio}
        disabled={props.busy}
        onChange={(e) => props.onAudio(e.currentTarget.checked)}
      >
        {t("Comparer aussi l’audio PCM original — FLAC/WAV entiers, 16/24/32 bits, mono/stéréo")}
      </CheckboxRow>
      <Show when={props.running || props.progress}>
        <div class="doctor-report-toolbar file-integrity-progress">
          <progress
            aria-label={t("Progression du contrôle des fichiers")}
            ref={(bar) =>
              createRenderEffect(() => {
                const progress = props.progress;
                if (progress) bar.value = progress.done;
                else bar.removeAttribute("value");
              })
            }
            max={Math.max(1, props.progress?.total ?? 1)}
          />
          <span role="status">
            {props.progress
              ? `${props.progress.done} / ${props.progress.total}`
              : t("Contrôle en attente…")}
          </span>
          <ActionButton icon="stop" onClick={props.onCancel}>
            {t("Arrêter")}
          </ActionButton>
        </div>
      </Show>
      <Show when={props.page}>
        {(page) => (
          <>
            <dl class="doctor-report-metrics file-integrity-counts">
              <For each={Object.entries(page().counts)}>
                {([key, n]) => (
                  <div class="doctor-report-card">
                    <dt>{t(integrityLabels[key as keyof typeof integrityLabels])}</dt>
                    <dd>{n}</dd>
                  </div>
                )}
              </For>
            </dl>
            <Show when={page().last_run}>
              {(run) => (
                <p class="muted">
                  {t("Dernier contrôle")} · {date(run().started_at)} · {run().done} / {run().total}
                </p>
              )}
            </Show>
            <ChoiceSelect
              label={t("État des fichiers")}
              value={props.status}
              disabled={props.busy}
              options={[
                { value: "", label: t("Tous") },
                ...Object.entries(integrityLabels).map(([value, label]) => ({
                  value,
                  label: t(label),
                })),
              ]}
              onChange={props.onStatus}
            />
            <Show
              when={page().items.length}
              fallback={<p>{t("Aucun fichier dans cette sélection.")}</p>}
            >
              <ul class="file-integrity-list">
                <For each={page().items}>
                  {(file) => (
                    <li>
                      <FileEvidence file={file} filePath={props.filePath} />
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={page().total > page().limit || page().offset > 0}>
              <Pagination
                offset={page().offset}
                size={page().limit}
                total={page().total}
                count={page().items.length}
                busy={props.busy}
                onOffset={props.onOffset}
              />
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
export function DuplicateFilesView(props: {
  page?: DuplicatePage | undefined;
  filePath?: FilePathSlot;
  kind: DuplicateKind;
  busy: boolean;
  refresh: JSX.Element;
  onKind: (s: DuplicateKind) => void;
  onOffset: (n: number) => void;
}) {
  return (
    <div class="doctor-report-stack file-integrity">
      <p class="muted">
        {t(
          "Résultats issus des mesures conservées. Vérifiez leur date et leur actualité avant toute décision. Aucun fichier audio n’est supprimé.",
        )}
      </p>
      <div class="doctor-report-toolbar file-integrity-toolbar">
        <ChoiceSelect
          value={props.kind}
          label={t("Preuve de doublon")}
          options={[
            { value: "file", label: t("Fichiers strictement identiques — SHA-256") },
            { value: "pcm", label: t("Audio original identique — PCM") },
            { value: "acoustic", label: t("Empreintes acoustiques identiques — Chromaprint") },
          ]}
          onChange={(s) => props.onKind(s as DuplicateKind)}
        />
        {props.refresh}
      </div>
      <Show when={props.kind === "acoustic"}>
        <p class="muted">
          {t(
            "Chromaprint indique une ressemblance acoustique, sans garantir une identité bit à bit.",
          )}
        </p>
      </Show>
      <a href="#/doctor/integrity">{t("Mesurer et vérifier les fichiers")}</a>
      <Show when={props.page}>
        {(page) => (
          <>
            <p>
              {page().total} {t("groupe(s) de doublons")}
            </p>
            <For each={page().items}>
              {(group) => (
                <section class="doctor-report-card">
                  <h2>
                    {group.total} {t("fichiers")}
                  </h2>
                  <ul class="file-integrity-list">
                    <For each={group.items}>
                      {(file) => (
                        <li>
                          <FileEvidence file={file} kind={props.kind} filePath={props.filePath} />
                        </li>
                      )}
                    </For>
                  </ul>
                  <Show when={group.total > group.items.length}>
                    <small>{t("Aperçu limité aux 100 premiers fichiers du groupe.")}</small>
                  </Show>
                </section>
              )}
            </For>
            <Show when={page().total > page().limit || page().offset > 0}>
              <Pagination
                offset={page().offset}
                size={page().limit}
                total={page().total}
                count={page().items.length}
                busy={props.busy}
                onOffset={props.onOffset}
              />
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
