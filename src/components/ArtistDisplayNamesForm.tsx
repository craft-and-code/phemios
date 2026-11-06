import { Button } from "../../packages/ui";
import { t } from "../i18n";
import "./CatalogueRelations.css";

export function ArtistDisplayNamesForm(props: {
  sort: string;
  aliases: string;
  busy: boolean;
  onSort: (value: string) => void;
  onAliases: (value: string) => void;
  onSave: (event: SubmitEvent) => void;
  onCancel: () => void;
}) {
  return (
    <form class="artist-names-editor" onSubmit={props.onSave}>
      <label>
        {t("Nom de tri")}
        <input
          required
          value={props.sort}
          maxLength={256}
          disabled={props.busy}
          onInput={(event) => props.onSort(event.currentTarget.value)}
        />
      </label>
      <label>
        {t("Alias · un par ligne")}
        <textarea
          rows={4}
          value={props.aliases}
          disabled={props.busy}
          onInput={(event) => props.onAliases(event.currentTarget.value)}
        />
      </label>
      <div class="annotation-edit-actions">
        <Button type="submit" tone="primary" disabled={props.busy || !props.sort.trim()}>
          {t("Enregistrer")}
        </Button>
        <Button disabled={props.busy} onClick={props.onCancel}>
          {t("Annuler")}
        </Button>
      </div>
    </form>
  );
}
