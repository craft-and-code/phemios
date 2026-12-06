import { Feedback } from "../components/Feedback";
import { For, Show, createSignal, onCleanup } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import { PhysicalField, PhysicalSelect } from "./PhysicalFields";
import { PhysicalImage, encodePhoto } from "./PhysicalCover";
import { localDate, newPhysicalId, type PhysicalRecord, type Loan } from "./model";
import type { PhysicalCollectionModel } from "./controller";
import type { QueueSearchItem } from "../library/queue-search";
export function PhysicalDigitalLink(props: {
  reference: string | null;
  label: string;
  onSelect: (reference: string | null, label: string) => void;
  search: (query: string) => Promise<QueueSearchItem[]>;
}) {
  const [query, setQuery] = createSignal(""),
    [rows, setRows] = createSignal<QueueSearchItem[]>([]),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true,
    ticket = 0;
  onCleanup(() => {
    alive = false;
    ticket++;
  });
  async function search() {
    const current = ++ticket;
    setBusy(true);
    setError("");
    try {
      const rows = await props.search(query());
      if (alive && current === ticket) setRows(rows);
    } catch (e) {
      if (alive && current === ticket) setError(String(e));
    } finally {
      if (alive && current === ticket) setBusy(false);
    }
  }
  return (
    <div class="physical-digital-link">
      <p>
        {props.reference
          ? props.label || t("Version numérique associée")
          : t("Aucune version numérique associée.")}
      </p>
      <div class="physical-inline">
        <PhysicalField
          name="digital-query"
          label="Rechercher un album numérique"
          value={query()}
          onInput={setQuery}
        />
        <Button busy={busy()} onClick={() => void search()}>
          {t("Rechercher")}
        </Button>
        <Show when={props.reference}>
          <Button onClick={() => props.onSelect(null, "")}>{t("Dissocier")}</Button>
        </Show>
      </div>
      <Show when={error()}>
        <Feedback error message={error()} />
      </Show>
      <ul class="physical-link-results">
        <For each={rows()}>
          {(row) => (
            <li>
              <Button
                onClick={() => {
                  if (row.reference) {
                    props.onSelect(row.reference, row.title);
                    setRows([]);
                  }
                }}
              >
                {row.title} · {row.detail}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <small>
        {t("Vérifiez l’édition avant de l’associer. La lecture utilise les fichiers numériques.")}
      </small>
    </div>
  );
}
export function PhysicalLoans(props: {
  row: PhysicalRecord;
  model: PhysicalCollectionModel;
  disabled: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const [draft, setDraft] = createSignal<Loan>({
      borrower: "",
      contact: "",
      started: localDate(),
      due: "",
      returned: null,
      notes: "",
    }),
    [returnDate, setReturnDate] = createSignal(localDate());
  const active = () => props.row.loans.find((l) => l.returned === null);
  return (
    <details
      class="physical-loan-tools"
      open={props.open}
      onToggle={(event) => props.onOpen(event.currentTarget.open)}
    >
      <summary>{t("Prêts et retours")}</summary>
      <Show
        when={active()}
        fallback={
          <form
            onSubmit={(e) => {
              e.preventDefault();
              props.onOpen(true);
              void props.model.lend(props.row, draft());
            }}
          >
            <fieldset disabled={props.disabled || props.row.revision === 0}>
              <legend>{t("Prêter cet exemplaire")}</legend>
              <div class="physical-fields">
                <PhysicalField
                  name="borrower"
                  label="Prêté à"
                  value={draft().borrower}
                  required
                  onInput={(v) => setDraft({ ...draft(), borrower: v })}
                />
                <PhysicalField
                  name="contact"
                  label="Contact (facultatif)"
                  value={draft().contact}
                  onInput={(v) => setDraft({ ...draft(), contact: v })}
                />
                <PhysicalField
                  name="started"
                  label="Date du prêt"
                  type="date"
                  required
                  value={draft().started}
                  onInput={(v) => setDraft({ ...draft(), started: v })}
                />
                <PhysicalField
                  name="due"
                  label="Retour prévu"
                  type="date"
                  value={draft().due}
                  onInput={(v) => setDraft({ ...draft(), due: v })}
                />
              </div>
              <Button type="submit" busy={props.model.busy()}>
                {t("Enregistrer le prêt")}
              </Button>
            </fieldset>
          </form>
        }
      >
        {(loan) => (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              props.onOpen(true);
              void props.model.giveBack(props.row, returnDate());
            }}
          >
            <p>
              <strong>
                {t("Prêté à")} {loan().borrower}
              </strong>{" "}
              · {loan().started}
              <Show when={loan().due}>
                {" "}
                · {t("Retour prévu")} {loan().due}
              </Show>
            </p>
            <fieldset disabled={props.disabled || props.row.revision === 0}>
              <legend class="sr-only">{t("Retour")}</legend>
              <div class="physical-inline">
                <PhysicalField
                  name="returned"
                  label="Date du retour"
                  type="date"
                  value={returnDate()}
                  required
                  onInput={setReturnDate}
                />
                <Button type="submit" busy={props.model.busy()}>
                  {t("Enregistrer le retour")}
                </Button>
              </div>
            </fieldset>
          </form>
        )}
      </Show>
      <Show when={props.row.loans.some((l) => l.returned !== null)}>
        <details>
          <summary>{t("Historique des prêts")}</summary>
          <For each={props.row.loans.filter((l) => l.returned !== null)}>
            {(l) => (
              <p>
                {l.borrower} · {l.started} → {l.returned}
              </p>
            )}
          </For>
        </details>
      </Show>
    </details>
  );
}
export function PhysicalPhotos(props: {
  row: PhysicalRecord;
  model: PhysicalCollectionModel;
  disabled: boolean;
}) {
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const [caption, setCaption] = createSignal(""),
    [kind, setKind] = createSignal("cover");
  async function upload(file: File) {
    try {
      if (file.size > 6 * 1024 * 1024)
        throw Error(t("Choisissez une photo JPEG ou PNG de 6 Mio maximum."));
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!alive) return;
      const extension =
        bytes[0] === 0xff && bytes[1] === 0xd8
          ? "jpg"
          : bytes[0] === 0x89 && bytes[1] === 0x50
            ? "png"
            : undefined;
      if (!extension) throw Error(t("Choisissez une photo JPEG ou PNG de 6 Mio maximum."));
      await props.model.upload(
        props.row,
        { id: newPhysicalId(), kind: kind(), caption: caption() || file.name, extension },
        encodePhoto(bytes),
      );
    } catch (e) {
      props.model.fail(e);
    }
  }
  return (
    <section class="physical-subsection">
      <h3>{t("Photos de cet exemplaire")}</h3>
      <Button
        disabled={
          props.row.revision === 0 ||
          props.disabled ||
          !props.row.item.musicbrainz ||
          props.row.photos.length >= 20
        }
        onClick={() => void props.model.acquireCover(props.row)}
      >
        {t("Récupérer la pochette de cette édition")}
      </Button>
      <fieldset disabled={props.disabled || props.row.revision === 0}>
        <legend>{t("Importer une photo")}</legend>
        <div class="physical-fields">
          <PhysicalSelect
            name="photo-kind"
            label="Vue"
            value={kind()}
            onChange={setKind}
            options={[
              ["cover", "Pochette"],
              ["back", "Verso"],
              ["spine", "Tranche"],
              ["media", "Support"],
              ["matrix", "Matrice"],
              ["defect", "Défaut"],
              ["other", "Autre"],
            ].map(([value, label]) => ({ value: value!, label: label! }))}
          />

          <PhysicalField
            name="photo-caption"
            label="Légende"
            value={caption()}
            onInput={setCaption}
          />
          <label class="physical-field">
            <span>{t("Photo JPEG / PNG — 6 Mio maximum")}</span>
            <input
              name="photo"
              type="file"
              accept="image/jpeg,image/png"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) void upload(file);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>
      </fieldset>
      <div class="physical-photos">
        <For each={props.row.photos}>
          {(p) => (
            <figure>
              <PhysicalImage row={props.row} api={props.model.api} photo={p.id} size={800}>
                {(src) => (
                  <Show when={src()}>
                    <a href={src()} target="_blank" rel="noopener noreferrer">
                      <img src={src()} alt={p.caption} loading="lazy" />
                    </a>
                  </Show>
                )}
              </PhysicalImage>
              <figcaption>
                {p.caption === "Album illustration — verify the pressing"
                  ? t("Illustration de l’album — pressage à vérifier")
                  : p.caption}
                <Show when={p.source}>
                  <a href={p.source!} target="_blank" rel="noopener noreferrer">
                    {p.credit || "Cover Art Archive"}
                  </a>
                </Show>
              </figcaption>
              <Button
                disabled={props.disabled || props.row.photos[0]?.id === p.id}
                onClick={() => void props.model.primaryPhoto(props.row, p.id)}
              >
                {props.row.photos[0]?.id === p.id
                  ? t("Image principale")
                  : t("Choisir comme image principale")}
              </Button>
              <Button
                disabled={props.disabled}
                onClick={() => void props.model.removePhoto(props.row, p.id)}
              >
                {t("Retirer la photo")}
              </Button>
            </figure>
          )}
        </For>
      </div>
    </section>
  );
}
