import { Icon } from "../Icon";
import { Button } from "../../../packages/ui/Button";
import { CheckboxRow } from "../../../packages/ui/CheckboxRow";
import { ChoiceSelect } from "../ChoiceSelect";
import type { SortKey } from "./model";
export function FolderFilters(props: {
  sort: SortKey;
  setSort: (v: SortKey) => void;
  reverse: boolean;
  setReverse: (v: boolean) => void;
  hidden: boolean;
  setHidden: (v: boolean) => void;
  audio: boolean;
  setAudio: (v: boolean) => void;
}) {
  return (
    <div class="folder-browser-options">
      <ChoiceSelect
        label="Trier par"
        value={props.sort}
        options={[
          { value: "name", label: "Nom" },
          { value: "modified", label: "Modification" },
          { value: "size", label: "Taille" },
          { value: "kind", label: "Type" },
        ]}
        onChange={(value) => props.setSort(value as SortKey)}
      />
      <Button
        title="Ordre inverse"
        icon={<Icon name="reverse" />}
        aria-pressed={props.reverse}
        onClick={() => props.setReverse(!props.reverse)}
      >
        Ordre inverse
      </Button>
      <CheckboxRow
        checked={props.hidden}
        onChange={(e) => props.setHidden(e.currentTarget.checked)}
      >
        Masqués
      </CheckboxRow>
      <CheckboxRow checked={props.audio} onChange={(e) => props.setAudio(e.currentTarget.checked)}>
        Audio uniquement
      </CheckboxRow>
    </div>
  );
}
