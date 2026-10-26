/** Minimal transactional IndexedDB fixture; commits are observable only after transaction completion. */
export function privateDatabaseFixture(initial: unknown) {
  const values = new Map<string, unknown>([["owner", initial]]);
  let writes = 0;
  const database = {
    onversionchange: undefined,
    close() {},
    transaction() {
      let aborted = false;
      const pending = new Map<string, unknown>();
      const tx = {
        oncomplete: undefined as (() => void) | undefined,
        onabort: undefined as (() => void) | undefined,
        onerror: undefined as (() => void) | undefined,
        abort() {
          aborted = true;
          queueMicrotask(() => tx.onabort?.());
        },
        objectStore() {
          return {
            get(key: string) {
              const request = {
                result: values.get(key),
                onsuccess: undefined as (() => void) | undefined,
              };
              queueMicrotask(() => {
                if (aborted) return;
                request.onsuccess?.();
                queueMicrotask(() => {
                  if (aborted) return;
                  for (const [key, value] of pending) values.set(key, value);
                  tx.oncomplete?.();
                });
              });
              return request;
            },
            put(value: unknown, key: string) {
              writes++;
              pending.set(key, value);
            },
          };
        },
      };
      return tx;
    },
  };
  return {
    values,
    writes: () => writes,
    indexedDB: {
      open() {
        const request = { result: database, onsuccess: undefined as (() => void) | undefined };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    },
  };
}
