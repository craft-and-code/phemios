import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
/** Open the OS picker in the initiating gesture; selection immediately submits the file. */
export function FileImportButton(props: {
  name: string;
  disabled?: boolean | undefined;
  onFile: (file: File) => void;
}) {
  let input!: HTMLInputElement;
  return (
    <>
      <input
        ref={(element) => {
          input = element;
        }}
        hidden
        type="file"
        accept="image/png,image/jpeg"
        aria-label={t("Image pour {0}", props.name)}
        disabled={props.disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) props.onFile(file);
        }}
      />
      <ActionButton
        icon="upload"
        disabled={props.disabled}
        aria-label={t("Importer une image pour {0}", props.name)}
        onClick={() => input.click()}
      >
        {t("Importer une image")}
      </ActionButton>
    </>
  );
}
