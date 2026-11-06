const prefix = "browse-v1:";
export const searchInputLimit = 8197;

/** Recognize the collection editor's saved syntax and its copied JSON. Aède validates the rule. */
export function collectionSearchInput(input: string) {
  const value = input.trim();
  if (value.startsWith("aede:")) return { query: value, kind: "tracks" } as const;
  if (
    !value.startsWith(prefix) &&
    !value.startsWith("{") &&
    !/^"(mode|view|years|alphabet|includeUnknownYear|query)"\s*:/.test(value)
  )
    return undefined;
  const payload = value.startsWith(prefix)
    ? value.slice(prefix.length).trim()
    : value.startsWith("{")
      ? value
      : `{${value}}`;
  let view: unknown;
  let result: unknown;
  try {
    const rule = JSON.parse(payload);
    view = rule?.view;
    result = rule?.result;
  } catch {
    // Invalid rules go to Aède for its validation error, never to an Internet provider.
  }
  const kind =
    ["albums", "boxsets", "compilations", "genres", "label", "composers"].includes(String(view)) ||
    (view === "search" && result === "albums")
      ? "albums"
      : "tracks";
  return { query: prefix + payload, kind } as const;
}

export function validSearchInput(value: string): boolean {
  const rule = collectionSearchInput(value);
  if (rule)
    return (
      value.length <= searchInputLimit &&
      !/\p{Cc}/u.test(value.replaceAll("\t", "").replaceAll("\r", "").replaceAll("\n", ""))
    );
  return value.length <= 120 && !/\p{Cc}/u.test(value);
}

/** Open the exact draft against the engine from which the collection came. */
export function collectionSearchHash(expression: string, source: "local" | "server"): string {
  const query = expression.startsWith(prefix) ? expression : `aede:${expression}`;
  return `#/search?q=${encodeURIComponent(query)}&source=${source}`;
}
