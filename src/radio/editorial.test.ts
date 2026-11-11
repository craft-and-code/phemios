import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createRadioEditorial, type RadioEditorialScope } from "./editorial";
const article = {
  language: "fr",
  pageId: 42,
  revision: 7,
  title: "Example Radio",
  text: "A station description.\n\nIts history.",
  retrievedAt: 1700000000000,
};
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
it("requires an explicit search and article selection, then reuses the attributed cache without searching", async () => {
  const titles = new Map<string, string>();
  const service = {
    search: vi.fn(async () => ({ language: "fr", rows: [{ pageId: 42, title: "Example Radio" }] })),
    article: vi.fn(async () => article),
    cached: vi.fn(async () => article),
  };
  let dispose!: () => void;
  const editor = createRoot((end) => {
    dispose = end;
    return createRadioEditorial(
      () => ({ uuid: "one", name: "Example", language: "fr" }),
      service,
      titles,
    );
  });
  await settle();
  expect(service.search).not.toHaveBeenCalled();
  expect(service.article).not.toHaveBeenCalled();
  await editor.search();
  await editor.select(editor.hits()[0]!);
  expect(editor.article()).toEqual(article);
  expect(titles.get("fr|one")).toBe("Example Radio");
  dispose();
  const cached = createRoot((end) => {
    dispose = end;
    return createRadioEditorial(
      () => ({ uuid: "one", name: "Example", language: "fr" }),
      service,
      titles,
    );
  });
  await settle();
  expect(cached.article()?.revision).toBe(7);
  expect(service.search).toHaveBeenCalledTimes(1);
  dispose();
});
it("retires late editorial text when the selected station changes", async () => {
  let complete!: (value: unknown) => void;
  let dispose!: () => void;
  const service = {
    search: vi.fn(async () => ({ language: "fr", rows: [{ pageId: 42, title: "Example Radio" }] })),
    article: vi.fn(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    ),
    cached: vi.fn(async () => null),
  };
  const host = createRoot((end) => {
    dispose = end;
    const [scope, setScope] = createSignal<RadioEditorialScope>({
      uuid: "one",
      name: "Example",
      language: "fr",
    });
    return { setScope, editor: createRadioEditorial(scope, service, new Map()) };
  });
  await host.editor.search();
  const pending = host.editor.select(host.editor.hits()[0]!);
  host.setScope({ uuid: "two", name: "Other", language: "fr" });
  complete(article);
  await pending;
  expect(host.editor.article()).toBeUndefined();
  expect(host.editor.busy()).toBe(false);
  dispose();
});
it("automatically displays one exact station title but refuses ambiguous names", async () => {
  for (const count of [1, 2]) {
    const service = {
      search: vi.fn(async () => ({
        language: "fr",
        rows: Array.from({ length: count }, (_, i) => ({ pageId: 42 + i, title: "Example Radio" })),
      })),
      article: vi.fn(async () => article),
      cached: vi.fn(async () => null),
    };
    let dispose!: () => void;
    const editor = createRoot((end) => {
      dispose = end;
      return createRadioEditorial(
        () => ({ uuid: "one", name: "Example Radio", language: "fr" }),
        service,
        new Map(),
        true,
      );
    });
    await settle();
    expect(service.article).toHaveBeenCalledTimes(count === 1 ? 1 : 0);
    expect(!!editor.article()).toBe(count === 1);
    dispose();
  }
});

it("matches a codec-labelled station to its country-qualified article without guessing another country", async () => {
  const service = {
    search: vi.fn(async () => ({
      language: "fr",
      rows: [
        { pageId: 42, title: "Example Radio (France)" },
        { pageId: 43, title: "Example Radio (Belgique)" },
      ],
    })),
    article: vi.fn(async () => ({ ...article, title: "Example Radio (France)" })),
    cached: vi.fn(async () => null),
  };
  let dispose!: () => void;
  const editor = createRoot((end) => {
    dispose = end;
    return createRadioEditorial(
      () => ({
        uuid: "qualified",
        name: "Example Radio [MP3 128kbps]",
        countryCode: "FR",
        language: "fr",
      }),
      service,
      new Map(),
      true,
    );
  });
  await settle();
  expect(service.article).toHaveBeenCalledWith("fr", "Example Radio (France)");
  expect(editor.article()?.pageId).toBe(42);
  dispose();
});
