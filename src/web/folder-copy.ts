/** Narrow File System Access subset: only a folder explicitly selected by the browser's own picker. */
export interface WebFolder {
  name: string;
  getDirectoryHandle(name: string, options: { create: boolean }): Promise<WebFolder>;
  getFileHandle(
    name: string,
    options: { create: boolean },
  ): Promise<{
    createWritable(): Promise<{
      write(bytes: ArrayBuffer): Promise<void>;
      close(): Promise<void>;
      abort(): Promise<void>;
    }>;
  }>;
}
export const folderPicker = () =>
  (
    window as Window & {
      showDirectoryPicker?: (options: { mode: "readwrite" }) => Promise<WebFolder>;
    }
  ).showDirectoryPicker;
/** Server paths are untrusted. Every component must remain a single portable name. */
export function exportComponents(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > 16 ||
    value.some(
      (part) =>
        typeof part !== "string" ||
        !part.trim() ||
        part.length > 180 ||
        /[/\\:\p{Cc}]/u.test(part) ||
        [".", ".."].includes(part) ||
        /[. ]$/.test(part),
    )
  )
    throw new Error("Chemin d’export invalide.");
  return value as string[];
}
/** A fresh export subfolder prevents replacing existing music. A canceled current file is never committed. */
export async function copyToWebFolder(input: {
  folder: WebFolder;
  references: readonly string[];
  read: (
    reference: string,
    signal: AbortSignal,
  ) => Promise<{ bytes: ArrayBuffer; components: string[] | undefined }>;
  signal: AbortSignal;
  progress: (done: number) => void;
}) {
  input.signal.throwIfAborted();
  const root = await input.folder.getDirectoryHandle(`Phemios-${crypto.randomUUID()}`, {
    create: true,
  });
  const seen = new Set<string>();
  for (let index = 0; index < input.references.length; index++) {
    input.signal.throwIfAborted();
    const file = await input.read(input.references[index]!, input.signal);
    input.signal.throwIfAborted();
    const components = exportComponents(file.components),
      identity = components.join("/").normalize("NFC").toLowerCase();
    if (seen.has(identity)) throw new Error("Deux fichiers ont le même nom de destination.");
    seen.add(identity);
    let folder = root;
    for (const part of components.slice(0, -1)) {
      input.signal.throwIfAborted();
      folder = await folder.getDirectoryHandle(part, { create: true });
    }
    input.signal.throwIfAborted();
    const handle = await folder.getFileHandle(components.at(-1)!, { create: true });
    input.signal.throwIfAborted();
    const writer = await handle.createWritable();
    try {
      input.signal.throwIfAborted();
      await writer.write(file.bytes);
      input.signal.throwIfAborted();
      await writer.close();
    } catch (failure) {
      try {
        await writer.abort();
      } catch {
        /* Preserve the initiating failure. */
      }
      throw failure;
    }
    input.signal.throwIfAborted();
    input.progress(index + 1);
  }
}
