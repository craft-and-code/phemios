import { vi } from "vitest";
/** Simulate a Turkish host's default casing without changing the OS locale. */
export async function withTurkishLoginLocale(work: () => void | Promise<void>) {
  const lowercase = String.prototype.toLocaleLowerCase;
  const localized = vi.spyOn(String.prototype, "toLocaleLowerCase").mockImplementation(function (
    this: string,
    locales?: Parameters<typeof lowercase>[0],
  ) {
    return lowercase.call(this, locales ?? "tr");
  });
  try {
    await work();
  } finally {
    localized.mockRestore();
  }
}
