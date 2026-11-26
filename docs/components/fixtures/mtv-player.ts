/** Same-origin synthetic transport; no provider or native host is contacted. */
export function mtvTestHost() {
  return {
    open: async () => new URL("/mtv-fixture/index.html", location.href).href,
    close: async (_url: string) => {},
  };
}
