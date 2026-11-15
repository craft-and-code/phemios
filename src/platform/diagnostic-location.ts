/** Keep a single known-origin source location when the renderer relays an exception. */
export function applicationFaultLocation(
  stack: unknown,
  page: string,
): { file: string; line: number; column: number } | undefined {
  if (typeof stack !== "string") return;
  const base = new URL(page);
  for (const frame of stack.slice(0, 8192).split("\n", 24)) {
    const match =
      /^(?:\s*at (?:[^()]* \()?|[^@]*@)((?:https?|tauri):\/\/[^\s()]+):(\d{1,9}):(\d{1,9})\)?\s*$/.exec(
        frame,
      );
    if (!match) continue;
    let url: URL;
    try {
      url = new URL(match[1]!);
    } catch {
      continue;
    }
    if (url.protocol !== base.protocol || url.host !== base.host || url.username || url.password)
      continue;
    if (!/^\/(?:src|packages|assets)\//.test(url.pathname)) continue;
    const file = url.pathname.split("/").at(-1) ?? "";
    if (!/^[A-Za-z0-9._-]{1,123}\.(?:tsx?|js)$/.test(file)) continue;
    return { file, line: Number(match[2]), column: Number(match[3]) };
  }
}
