import { expect, it } from "vitest";
import { rememberLogin, readKnownLogins } from "./known-logins";
import { saveLoginPreference } from "./login-preference";
const storage = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
  };
};
it("remembers bounded login labels, migrates the old server and never retains a secret", () => {
  const store = storage();
  saveLoginPreference(store, "http://localhost:3413", "former");
  rememberLogin(store, { source: "local", server: "local", username: "listener" });
  expect(readKnownLogins(store).map((row) => row.username)).toEqual(["listener", "former"]);
  for (let i = 0; i < 25; i++)
    rememberLogin(store, { source: "local", server: "local", username: `listener${i}` });
  expect(readKnownLogins(store)).toHaveLength(20);
  expect([...store.values.values()].join("")).not.toMatch(/password|token/);
});
it("preserves unreadable stores and rejects technical principals and secret-bearing addresses", () => {
  const store = storage();
  for (const row of [
    { source: "local" as const, server: "local", username: "phemios-local" },
    {
      source: "server" as const,
      server: "http://user:secret@localhost:3413",
      username: "listener",
    },
  ])
    expect(() => rememberLogin(store, row)).toThrow();
  store.setItem("phemios.known-logins.v1", "{broken");
  expect(() =>
    rememberLogin(store, { source: "local", server: "local", username: "new" }),
  ).toThrow();
  expect(store.getItem("phemios.known-logins.v1")).toBe("{broken");
});
