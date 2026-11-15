import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createTransferRecipe } from "./transfer-recipe";
import type { PlayerVolume } from "./players";
const folder: PlayerVolume = {
  id: "mount:1",
  name: "Exports",
  path: "/output",
  kind: "folder",
  format: "",
  adapter: "mounted",
};
const tick = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
it("resets the recipe after deselection and loss of the selected destination, retaining it during refresh", async () => {
  const state = createRoot((dispose) => {
    const [volumes, setVolumes] = createSignal<readonly PlayerVolume[]>([folder]);
    const [pending, setPending] = createSignal(false);
    return { dispose, setVolumes, setPending, recipe: createTransferRecipe(volumes, pending) };
  });
  try {
    await tick();
    state.recipe.select("mount:1");
    state.recipe.setOptions({ format: "mp3", verify: false, replace: true });
    await tick();
    state.setPending(true);
    state.setVolumes([]);
    await tick();
    expect(state.recipe.options().format).toBe("mp3");
    state.setPending(false);
    await tick();
    expect(state.recipe.selected()).toBe("");
    expect(state.recipe.options()).toEqual({ format: "original", verify: true, replace: false });
    state.setVolumes([folder]);
    state.recipe.select("mount:1");
    state.recipe.setOptions({ format: "aac", verify: false, replace: true });
    state.recipe.select("");
    await tick();
    expect(state.recipe.options()).toEqual({ format: "original", verify: true, replace: false });
  } finally {
    state.dispose();
  }
});
it("keeps adapter restrictions when switching between iPod, MTP and a folder", async () => {
  const state = createRoot((dispose) => ({
    dispose,
    recipe: createTransferRecipe(
      () => [
        folder,
        { ...folder, id: "mount:2", adapter: "ipod" },
        { ...folder, id: "mtp:3", adapter: "mtp" },
      ],
      () => false,
    ),
  }));
  try {
    await tick();
    state.recipe.select("mount:1");
    state.recipe.setOptions({ format: "mp3", verify: true, replace: true });
    state.recipe.select("mtp:3");
    expect(state.recipe.options()).toEqual({ format: "mp3", verify: true, replace: false });
    state.recipe.select("mount:2");
    expect(state.recipe.options()).toEqual({ format: "original", verify: false, replace: false });
  } finally {
    state.dispose();
  }
});

it("retains other destinations and their recipe when the first is lost", async () => {
  const state = createRoot((dispose) => {
    const [volumes, setVolumes] = createSignal([folder, { ...folder, id: "mount:2" }]);
    return { dispose, setVolumes, recipe: createTransferRecipe(volumes, () => false) };
  });
  try {
    await tick();
    state.recipe.add("mount:1");
    state.recipe.add("mount:2");
    state.recipe.add("mount:2");
    state.recipe.setOptions({ format: "flac", verify: true, replace: false });
    expect(state.recipe.destinations()).toEqual(["mount:1", "mount:2"]);
    state.setVolumes([{ ...folder, id: "mount:2" }]);
    await tick();
    expect(state.recipe.destinations()).toEqual(["mount:2"]);
    expect(state.recipe.selected()).toBe("mount:2");
    expect(state.recipe.options().format).toBe("flac");
    state.recipe.toggle("mount:2");
    await tick();
    expect(state.recipe.options().format).toBe("original");
  } finally {
    state.dispose();
  }
});
it("limits parallel selection and keeps iPod and MTP transfers separate", async () => {
  const state = createRoot((dispose) => ({
    dispose,
    recipe: createTransferRecipe(
      () => [
        ...Array.from({ length: 9 }, (_, i) => ({ ...folder, id: `mount:${i}` })),
        { ...folder, id: "ipod", adapter: "ipod" },
        { ...folder, id: "mtp", adapter: "mtp" },
      ],
      () => false,
    ),
  }));
  try {
    await tick();
    state.recipe.toggle("ipod");
    expect(state.recipe.options().verify).toBe(false);
    expect(() => state.recipe.toggle("mount:1")).toThrow();
    state.recipe.toggle("ipod");
    state.recipe.toggle("mtp");
    expect(() => state.recipe.toggle("mount:1")).toThrow();
    state.recipe.toggle("mtp");
    for (let i = 0; i < 8; i++) state.recipe.toggle(`mount:${i}`);
    expect(() => state.recipe.toggle("mount:8")).toThrow();
    expect(state.recipe.destinations()).toHaveLength(8);
  } finally {
    state.dispose();
  }
});

it("preserves the source exclusion choice when an iPod replaces a destination", () => {
  const { recipe, dispose } = createRoot((dispose) => ({
    dispose,
    recipe: createTransferRecipe(
      () => [folder, { ...folder, id: "mount:2", adapter: "ipod" }],
      () => false,
    ),
  }));
  try {
    recipe.setOptions({ ...recipe.options(), includeExcluded: true });
    recipe.select("mount:2");
    expect(recipe.options()).toEqual({
      format: "original",
      verify: false,
      replace: false,
      includeExcluded: true,
    });
    recipe.select("");
    expect(recipe.options()).toEqual({
      format: "original",
      verify: true,
      replace: false,
      includeExcluded: true,
    });
  } finally {
    dispose();
  }
});

it("retires a selected destination when discovery still lists it as unavailable", () => {
  const { recipe, setVolumes, dispose } = createRoot((dispose) => {
    const [volumes, setVolumes] = createSignal([folder]);
    return { recipe: createTransferRecipe(volumes, () => false), setVolumes, dispose };
  });
  try {
    recipe.select("mount:1");
    setVolumes([{ ...folder, available: false }]);
    expect(recipe.selected()).toBe("");
    expect(recipe.destinations()).toEqual([]);
  } finally {
    dispose();
  }
});
