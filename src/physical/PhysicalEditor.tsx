import { For, Show, createMemo, createSignal, createEffect, onCleanup } from "solid-js";
import { ActionButton } from "../components/ActionButton";
import { Button } from "../../packages/ui/Button";
import { ConfirmationDialog } from "../components/ConfirmationDialog";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import {
  formats,
  statuses,
  newPhysicalItem,
  type PhysicalItem,
  type PhysicalRecord,
} from "./model";
import type { PhysicalCollectionModel } from "./controller";
import type { QueueSearchItem } from "../library/queue-search";
import {
  PhysicalField,
  PhysicalSelect,
  PhysicalMoney,
  PhysicalGrades,
  PhysicalWear,
} from "./PhysicalFields";
import { PhysicalCover, PhysicalImage } from "./PhysicalCover";
import { PhysicalContents } from "./PhysicalContents";
import { PhysicalDigitalLink, PhysicalLoans, PhysicalPhotos } from "./PhysicalAttachments";
export function PhysicalEditor(props: {
  row: PhysicalRecord;
  loansOpen: boolean;
  onLoansOpen: (open: boolean) => void;
  onClose: () => void;
  onSaved?: ((next: boolean) => void) | undefined;
  scanNext?: boolean | undefined;
  model: PhysicalCollectionModel;
  cover?: ((row: PhysicalRecord) => string | undefined) | undefined;
  search: (q: string) => Promise<QueueSearchItem[]>;
  onPlay: (ref: string) => void | Promise<void>;
}) {
  const initial = JSON.stringify(props.row.item),
    [draft, setDraft] = createSignal<PhysicalItem>(structuredClone(props.row.item)),
    [clean, setClean] = createSignal(false),
    [deleting, setDeleting] = createSignal(false),
    [tags, setTags] = createSignal(props.row.item.tags.join(", ")),
    [priceFresh, setPriceFresh] = createSignal(false);
  createEffect(() => {
    const value = props.model.price();
    const remaining = (value?.expires_at ?? 0) * 1000 - Date.now();
    setPriceFresh(remaining > 0);
    if (remaining > 0) {
      const timer = setTimeout(() => setPriceFresh(false), remaining);
      onCleanup(() => clearTimeout(timer));
    }
  });
  const dirty = createMemo(() => JSON.stringify(draft()) !== initial),
    view = () => ({ ...props.row, item: draft() }),
    disabled = () => props.model.busy() || !props.model.canWrite;
  createEffect(() => props.model.setDraftDirty(dirty()));
  onCleanup(() => props.model.setDraftDirty(false));
  const patch = (value: Partial<PhysicalItem>) => setDraft({ ...draft(), ...value });
  const field = (
    key:
      | "artist"
      | "title"
      | "edition"
      | "barcode"
      | "label"
      | "catalogue_number"
      | "country"
      | "matrix"
      | "location",
    label: string,
    required = false,
  ) => (
    <PhysicalField
      name={key}
      label={label}
      required={required}
      value={draft()[key]}
      onInput={(v) => patch({ [key]: v })}
      max={key === "barcode" ? 64 : key === "artist" || key === "title" ? 512 : 1024}
      inputMode={key === "barcode" ? "numeric" : "text"}
    />
  );
  const detail = (key: string, label: string) => (
    <PhysicalField
      name={key}
      label={label}
      value={draft().details[key] ?? ""}
      onInput={(v) => patch({ details: { ...draft().details, [key]: v } })}
    />
  );
  return (
    <section class="physical-editor" aria-label={t("Fiche de l’exemplaire")}>
      <div class="physical-editor-heading">
        <h2>{props.row.revision ? t("Mon exemplaire") : t("Ajouter un objet")}</h2>
        <Button disabled={props.model.busy()} onClick={props.onClose}>
          {t("Fermer")}
        </Button>
      </div>
      <div class="physical-editor-layout">
        <aside class="physical-item-preview">
          <PhysicalImage row={props.row} api={props.model.api} fallback={props.cover?.(view())}>
            {(src) => <PhysicalCover row={view()} src={src()} clean={clean()} />}
          </PhysicalImage>
          <CheckboxRow checked={clean()} onChange={(e) => setClean(e.currentTarget.checked)}>
            {t("Afficher la pochette originale")}
          </CheckboxRow>
          <small>{t("Illustration de l’état — les images originales restent intactes.")}</small>
          <Show when={draft().digital_reference}>
            <Button onClick={() => void props.onPlay(draft().digital_reference!)}>
              {t("Lire la version numérique")}
            </Button>
          </Show>
        </aside>
        <div class="physical-editor-content">
          <Show when={props.row.revision === 0 || dirty()}>
            <p class="physical-help" role="status">
              {t(
                props.row.revision === 0
                  ? "Enregistrez l’exemplaire pour ajouter une pochette, des photos ou un prêt."
                  : "Enregistrez vos modifications avant de gérer les photos, les prêts ou les prix.",
              )}
            </p>
          </Show>
          <details
            class="physical-photo-tools"
            open={
              props.row.revision > 0 && !props.row.photos.length && !!props.row.item.musicbrainz
            }
          >
            <summary>{t("Pochette et photos")}</summary>
            <PhysicalPhotos
              row={props.row}
              model={props.model}
              disabled={props.row.revision === 0 || disabled() || dirty()}
            />
          </details>
          <PhysicalLoans
            row={props.row}
            open={props.loansOpen}
            onOpen={props.onLoansOpen}
            model={props.model}
            disabled={props.row.revision === 0 || disabled() || dirty()}
          />

          <form
            aria-label={t("Modifier l’exemplaire")}
            onSubmit={(e) => {
              e.preventDefault();
              void props.model.save(props.row, draft()).then((row) => {
                if (row) props.onSaved?.(false);
              });
            }}
          >
            <fieldset disabled={disabled()}>
              <legend class="sr-only">{t("Informations de l’exemplaire")}</legend>
              <div class="physical-fields">
                {field("title", "Titre", true)}
                {field("artist", "Artiste")}
                <PhysicalSelect
                  name="format"
                  label="Objet"
                  value={draft().format}
                  onChange={(v) => patch({ format: v as PhysicalItem["format"] })}
                  options={Object.entries(formats).map(([value, label]) => ({ value, label }))}
                />
                <PhysicalSelect
                  name="status"
                  label="Statut"
                  value={draft().status}
                  onChange={(v) => patch({ status: v as PhysicalItem["status"] })}
                  options={Object.entries(statuses).map(([value, label]) => ({ value, label }))}
                />
                {field("location", "Emplacement")}
                {field("barcode", "Code-barres")}
              </div>
              <details>
                <summary>{t("Édition et particularités")}</summary>
                <div class="physical-fields">
                  {field("edition", "Édition / pressage")}
                  <PhysicalField
                    name="year"
                    label="Année"
                    value={draft().year === null ? "" : String(draft().year)}
                    type="number"
                    onInput={(v) => patch({ year: v ? Number(v) : null })}
                  />
                  {field("label", "Label")}
                  {field("catalogue_number", "Référence catalogue")}
                  {field("country", "Pays")}
                  {field("matrix", "Matrice / runout")}
                  {detail("diameter", "Diamètre du vinyle")}
                  {detail("speed", "Vitesse")}
                  {detail("colour", "Couleur / picture disc")}
                  {detail("weight", "Poids du vinyle")}
                  {detail("packaging", "Conditionnement")}
                  {detail("number", "Numéro de l’exemplaire")}
                  {detail("limited", "Tirage limité")}
                  {detail("signature", "Dédicace / signature")}
                  {detail("tape_type", "Type de bande / cassette")}
                  {detail("provenance", "Provenance / authenticité")}
                </div>
              </details>
              <details open>
                <summary>{t("État du support et de la pochette")}</summary>
                <p class="physical-help">
                  {t(
                    "M : neuf · NM : quasi neuf · VG+ : très bon + · VG : très bon · G : bon · F/P : usé. L’état sonore doit être évalué séparément.",
                  )}
                </p>
                <PhysicalGrades item={draft()} onChange={(condition) => patch({ condition })} />
                <PhysicalField
                  name="defects"
                  label="Défauts et observations"
                  value={draft().condition.defects}
                  max={8192}
                  onInput={(defects) => patch({ condition: { ...draft().condition, defects } })}
                />
                <div class="physical-inline physical-inspection">
                  <CheckboxRow
                    checked={draft().condition.tested}
                    onChange={(e) =>
                      patch({
                        condition: { ...draft().condition, tested: e.currentTarget.checked },
                      })
                    }
                  >
                    {t("Lecture du support vérifiée")}
                  </CheckboxRow>
                  <PhysicalField
                    name="inspection"
                    label="Date d’inspection"
                    type="date"
                    value={draft().condition.inspected}
                    onInput={(inspected) =>
                      patch({ condition: { ...draft().condition, inspected } })
                    }
                  />
                </div>
              </details>
              <details>
                <summary>{t("Usure visuelle")}</summary>
                <PhysicalWear wear={draft().wear} onChange={(wear) => patch({ wear })} />
                <div class="physical-inline">
                  <Button
                    onClick={() => {
                      const intensity =
                        (
                          {
                            M: 0,
                            NM: 6,
                            "VG+": 18,
                            VG: 36,
                            "G+": 52,
                            G: 65,
                            F: 82,
                            P: 95,
                          } as Record<string, number>
                        )[draft().condition.sleeve] ?? 0;
                      patch({
                        wear: {
                          edges: intensity,
                          ring: draft().format === "vinyl" ? intensity : 0,
                          creases: Math.round(intensity * 0.6),
                          fading: Math.round(intensity * 0.5),
                          scuffs: Math.round(intensity * 0.4),
                        },
                      });
                    }}
                  >
                    {t("Suggérer selon l’état de la pochette")}
                  </Button>
                  <Button onClick={() => patch({ wear: newPhysicalItem().wear })}>
                    {t("Réinitialiser l’usure")}
                  </Button>
                </div>
              </details>
              <details>
                <summary>{t("Acquisition et valeur")}</summary>
                <div class="physical-fields">
                  <PhysicalField
                    name="acquired"
                    label="Date d’acquisition"
                    type="date"
                    value={draft().acquisition.date}
                    onInput={(date) => patch({ acquisition: { ...draft().acquisition, date } })}
                  />
                  <PhysicalField
                    name="seller"
                    label="Vendeur / magasin"
                    value={draft().acquisition.seller}
                    onInput={(seller) => patch({ acquisition: { ...draft().acquisition, seller } })}
                  />
                  <PhysicalField
                    name="acquisition-source"
                    label="Achat, cadeau, échange…"
                    value={draft().acquisition.source}
                    onInput={(source) => patch({ acquisition: { ...draft().acquisition, source } })}
                  />
                  <PhysicalMoney
                    label="Prix payé"
                    value={draft().acquisition.paid}
                    onChange={(paid) => patch({ acquisition: { ...draft().acquisition, paid } })}
                  />
                  <PhysicalMoney
                    label="Frais d’acquisition"
                    value={draft().acquisition.shipping}
                    onChange={(shipping) =>
                      patch({ acquisition: { ...draft().acquisition, shipping } })
                    }
                  />
                  <PhysicalMoney
                    label="Estimation personnelle"
                    value={draft().estimated}
                    onChange={(estimated) => patch({ estimated })}
                  />
                  <PhysicalMoney
                    label="Prix de vente souhaité"
                    value={draft().asking}
                    onChange={(asking) => patch({ asking })}
                  />
                  <PhysicalMoney
                    label="Prix de vente obtenu"
                    value={draft().sold}
                    onChange={(sold) => patch({ sold })}
                  />
                  <PhysicalField
                    name="sold-at"
                    label="Date de vente"
                    type="date"
                    value={draft().sold_at}
                    onInput={(sold_at) => patch({ sold_at })}
                  />
                </div>
              </details>
              <details>
                <summary>{t("Contenant et contenu")}</summary>
                <PhysicalContents
                  row={props.row}
                  parent={draft().parent}
                  onParent={(parent) => patch({ parent })}
                  model={props.model}
                  dirty={dirty()}
                />
                <For each={draft().expected}>
                  {(part, i) => (
                    <div class="physical-expected">
                      <PhysicalField
                        name={`part-${i()}`}
                        label="Élément attendu"
                        value={part.label}
                        onInput={(label) =>
                          patch({
                            expected: draft().expected.map((p, n) =>
                              n === i() ? { ...p, label } : p,
                            ),
                          })
                        }
                      />
                      <PhysicalField
                        name={`quantity-${i()}`}
                        label="Quantité attendue"
                        type="number"
                        value={String(part.quantity)}
                        onInput={(v) =>
                          patch({
                            expected: draft().expected.map((p, n) =>
                              n === i() ? { ...p, quantity: Number(v) } : p,
                            ),
                          })
                        }
                      />
                      <PhysicalField
                        name={`present-${i()}`}
                        label="Quantité présente"
                        type="number"
                        value={String(part.present)}
                        onInput={(v) =>
                          patch({
                            expected: draft().expected.map((p, n) =>
                              n === i() ? { ...p, present: Number(v) } : p,
                            ),
                          })
                        }
                      />
                      <Button
                        onClick={() =>
                          patch({ expected: draft().expected.filter((_, n) => n !== i()) })
                        }
                      >
                        {t("Retirer")}
                      </Button>
                    </div>
                  )}
                </For>
                <Button
                  disabled={draft().expected.length >= 128}
                  onClick={() =>
                    patch({
                      expected: [...draft().expected, { label: "", quantity: 1, present: 1 }],
                    })
                  }
                >
                  {t("Ajouter un élément attendu")}
                </Button>
              </details>
              <details>
                <summary>{t("Version numérique")}</summary>
                <PhysicalDigitalLink
                  reference={draft().digital_reference}
                  label={draft().details.digital_title ?? ""}
                  search={props.search}
                  onSelect={(digital_reference, title) =>
                    patch({
                      digital_reference,
                      details: { ...draft().details, digital_title: title },
                    })
                  }
                />
              </details>
              <details>
                <summary>{t("Identification en ligne et revente")}</summary>
                <div class="physical-fields">
                  <PhysicalField
                    name="musicbrainz"
                    label="Identifiant d’édition MusicBrainz"
                    value={draft().musicbrainz ?? ""}
                    max={36}
                    onInput={(v) => patch({ musicbrainz: v || null })}
                  />
                  <PhysicalField
                    name="discogs"
                    label="Identifiant d’édition Discogs"
                    value={draft().discogs === null ? "" : String(draft().discogs)}
                    inputMode="numeric"
                    onInput={(v) => patch({ discogs: v ? Number(v) : null })}
                  />
                </div>
                <p class="physical-help">
                  {t(
                    "L’estimation personnelle est indépendante des prix des annonces. Confirmez l’édition exacte avant une consultation.",
                  )}
                </p>
              </details>
              <PhysicalField
                name="tags"
                label="Étiquettes (séparées par des virgules)"
                value={tags()}
                onInput={(v) => {
                  setTags(v);
                  patch({
                    tags: v
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  });
                }}
              />
              <label class="physical-field">
                <span>{t("Notes personnelles")}</span>
                <textarea
                  name="notes"
                  rows="5"
                  maxlength="16384"
                  value={draft().notes}
                  onInput={(e) => patch({ notes: e.currentTarget.value })}
                />
              </label>
              <div class="physical-save">
                <ActionButton type="submit" class="primary" icon="check" busy={props.model.busy()}>
                  {t("Enregistrer l’exemplaire")}
                </ActionButton>
                <Show when={props.scanNext}>
                  <Button
                    onClick={(e) => {
                      const form = e.currentTarget.form;
                      if (form?.reportValidity())
                        void props.model.save(props.row, draft()).then((row) => {
                          if (row) props.onSaved?.(true);
                        });
                    }}
                    busy={props.model.busy()}
                  >
                    {t("Enregistrer et scanner le suivant")}
                  </Button>
                </Show>
                <Show when={dirty()}>
                  <span role="status">{t("Modifications non enregistrées")}</span>
                </Show>
              </div>
            </fieldset>
          </form>
          <Show when={props.row.revision > 0}>
            <section class="physical-subsection">
              <h3>{t("Prix sur Internet")}</h3>
              <Button
                disabled={
                  dirty() ||
                  props.model.busy() ||
                  (!props.row.item.discogs && !props.row.item.musicbrainz)
                }
                onClick={() => void props.model.consultPrice()}
              >
                {t("Consulter les prix Discogs")}
              </Button>
              <Show when={props.row.item.discogs}>
                <a
                  href={`https://www.discogs.com/release/${props.row.item.discogs}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("Voir l’édition sur Discogs")}
                </a>
              </Show>
              <Show when={priceFresh() && props.model.price()}>
                {(p) => (
                  <div class="physical-price">
                    <p>
                      {p().lowest_price
                        ? new Intl.NumberFormat(undefined, {
                            style: "currency",
                            currency: p().lowest_price!.currency,
                          }).format(p().lowest_price!.value)
                        : t("Aucun prix disponible")}{" "}
                      · {t("Prix d’annonce le plus bas, pas une vente constatée")}
                    </p>
                    <p>
                      {new Date(p().fetched_at * 1000).toLocaleString()} · {p().num_for_sale ?? "—"}{" "}
                      {t("annonces")}
                    </p>
                    <a href={p().source} target="_blank" rel="noopener noreferrer">
                      {p().attribution}
                    </a>
                  </div>
                )}
              </Show>
            </section>
            <div class="physical-danger">
              <Button
                tone="danger"
                disabled={disabled() || dirty()}
                onClick={() => setDeleting(true)}
              >
                {t("Supprimer cet exemplaire")}
              </Button>
            </div>
          </Show>
        </div>
      </div>
      <Show when={deleting()}>
        <ConfirmationDialog
          title={t("Supprimer cet exemplaire ?")}
          description={`${props.row.item.artist} — ${props.row.item.title}. ${t("Les composants et les prêts en cours doivent être détachés ou retournés avant la suppression.")}`}
          confirmLabel={t("Supprimer")}
          busy={props.model.busy()}
          onCancel={() => setDeleting(false)}
          onConfirm={() => void props.model.remove(props.row)}
        />
      </Show>
    </section>
  );
}
