import { t } from "../i18n";
/** Clipboard work starts within the user gesture, including WebKit's promised-Blob path. */
export async function copyText(content: Promise<string>): Promise<void> {
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": content.then((p) => new Blob([p], { type: "text/plain" })),
      }),
    ]);
  } else {
    const value = await content;
    if (!navigator.clipboard?.writeText) throw Error(t("Le presse-papiers est indisponible."));
    await navigator.clipboard.writeText(value);
  }
}
