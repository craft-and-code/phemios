import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createFreshStatus } from "./fresh-status";

it("omits a status published before the view opened, then follows new ones", () => {
  createRoot((dispose) => {
    const [status, setStatus] = createSignal("Enregistré dans votre compte Aède.");
    const fresh = createFreshStatus(status);
    expect(fresh()).toBe("");
    setStatus("Enregistrement…");
    expect(fresh()).toBe("Enregistrement…");
    setStatus("Enregistré dans votre compte Aède.");
    expect(fresh()).toBe("Enregistré dans votre compte Aède.");
    dispose();
  });
});
