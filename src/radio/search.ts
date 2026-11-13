export interface RadioCriteria {
  name: string;
  country: string;
  tag: string;
  secureOnly: boolean;
}
/** WebKit gets explicit Enter submission on text fields, without changing checkbox/button keys. */
export function radioEnterSearch(key: string, type: string): boolean {
  return key === "Enter" && ["text", "search"].includes(type);
}
