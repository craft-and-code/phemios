/** Fictional local input bytes; no correction dataset or external response. */
export function inputFile(name: string, contents: string | number[]) {
  const bytes =
    typeof contents === "string" ? new TextEncoder().encode(contents) : new Uint8Array(contents);
  return { name, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer };
}
