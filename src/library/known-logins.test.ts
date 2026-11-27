import { withTurkishLoginLocale } from "./login-locale-test-fixtures";
import { expect, it } from "vitest";
import { rememberLogin, readKnownLogins, loginKey } from "./known-logins";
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

it("compares ASCII login names independently of the system locale", async () => {
  await withTurkishLoginLocale(() => {
    expect("ADMIN".toLocaleLowerCase()).toBe("admın");
    expect("ADMIN".toLocaleLowerCase("en-US")).toBe("admin");
    const store = storage();
    const upper = { source: "local" as const, server: "local", username: "ADMIN" };
    const lower = { ...upper, username: "admin" };
    expect(loginKey(upper)).toBe(loginKey(lower));
    rememberLogin(store, upper);
    rememberLogin(store, lower);
    expect(readKnownLogins(store)).toHaveLength(1);
    expect(() => rememberLogin(store, { ...upper, username: "PHEMIOS-LOCAL" })).toThrow();
  });
});

it("reads legacy case variants as one recent login without rewriting the stored bytes", () => {
  const store = storage();
  const recent = { source: "local" as const, server: "local", username: "ADMIN" };
  const older = { ...recent, username: "admin" };
  const other = { ...recent, username: "listener" };
  const raw = JSON.stringify({ version: 1, items: [recent, older, other] });
  store.setItem("phemios.known-logins.v1", raw);
  expect(readKnownLogins(store)).toEqual([recent, other]);
  expect(store.getItem("phemios.known-logins.v1")).toBe(raw);
  rememberLogin(store, older);
  expect(readKnownLogins(store)).toEqual([older, other]);
});
