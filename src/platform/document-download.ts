/** Browser downloads respect the user's download-folder/prompt policy; no filesystem path is claimed. */
export function downloadDocument(
  document: string | Blob,
  filename: string,
  type = "text/plain;charset=utf-8",
) {
  const blob = typeof document === "string" ? new Blob([document], { type }) : document;
  const url = URL.createObjectURL(blob),
    anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename.replace(/[/\\:\p{Cc}]/gu, "-").slice(0, 180);
  anchor.rel = "noopener";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "Téléchargements du navigateur";
}
