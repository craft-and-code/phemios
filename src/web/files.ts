/** Browser downloads respect the user's download-folder/prompt policy; no filesystem path is claimed. */
export function webDownload(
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
/** Explicit, bounded local JSON selection; report paths are inert text and never opened. */
export function webImportJson(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (file.size > 16 * 1024 * 1024) {
        reject(new Error("Rapport trop volumineux (16 Mio maximum)."));
        return;
      }
      void file.text().then(resolve, reject);
    };
    input.click();
  });
}
