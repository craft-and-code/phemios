import { createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import { interfaceProfileIdentity } from "./account-preferences";
import {
  parseOutputProfiles,
  physicalOutput,
  type ListeningPolicy,
  type OutputProfileData,
} from "./output-profile-store";
type Entry = { id: string; name: string; readonly: boolean };
type Snapshot = {
  version: number;
  revision: number;
  presets: Entry[];
  id?: string;
  profile?: unknown;
};
/** Associates existing native presets with physical outputs; never persists the listening volume. */
export function createOutputProfiles(host: {
  device: () => string;
  policy: () => ListeningPolicy;
  revision: () => number;
  /** Changes when a newer transport or DSP intent supersedes profile preflight. */
  context: () => string;
  enabled: () => boolean;
  call: (request: string) => Promise<string>;
  read: () => Promise<string>;
  apply: (
    document: string,
    policy: ListeningPolicy,
    device: string,
    current: () => boolean,
  ) => Promise<void>;
}) {
  const [data, setData] = createSignal<OutputProfileData>({ version: 1, bindings: [] });
  const [library, setLibrary] = createSignal<Snapshot>({ version: 1, revision: 0, presets: [] });
  const [selected, setSelected] = createSignal("");
  const [busy, setBusy] = createSignal(false),
    [mutating, setMutating] = createSignal(false),
    [error, setError] = createSignal("");
  const [savedRevision, setSavedRevision] = createSignal(host.revision());
  let scope: ReturnType<typeof interfaceProfileIdentity> | undefined;
  let epoch = 0,
    blocked = false,
    disposed = false;
  const key = () => "phemios.output-profiles.v1:" + encodeURIComponent(scope?.owner ?? "device");
  const currentDevice = () => physicalOutput(host.device());
  const binding = () => data().bindings.find((b) => b.device === currentDevice());
  function reload() {
    scope = undefined;
    epoch++;
    blocked = false;
    setBusy(false);
    setMutating(false);
    setSelected("");
    setLibrary({ version: 1, revision: 0, presets: [] });
    setData({ version: 1, bindings: [] });
    setError("");
    try {
      scope = interfaceProfileIdentity();
      const value = parseOutputProfiles(localStorage.getItem(key()));
      setData(value);
      setSelected(value.bindings.find((b) => b.device === currentDevice())?.id ?? "");
    } catch (failure) {
      blocked = true;
      setError(String(failure));
    }
  }
  function commit(next: OutputProfileData) {
    if (blocked || scope !== interfaceProfileIdentity())
      throw Error(t("Profils de sortie invalides."));
    const raw = JSON.stringify(next);
    parseOutputProfiles(raw);
    localStorage.setItem(key(), raw);
    setData(next);
  }
  async function request(value: object, current: () => boolean) {
    const reply = JSON.parse(await host.call(JSON.stringify(value))) as Snapshot;
    if (!current()) throw Error(t("La sortie audio a changé."));
    if (
      reply.version !== 1 ||
      !Number.isSafeInteger(reply.revision) ||
      !Array.isArray(reply.presets) ||
      reply.presets.length > 512 ||
      reply.presets.some(
        (e) =>
          !e ||
          typeof e.id !== "string" ||
          typeof e.name !== "string" ||
          typeof e.readonly !== "boolean",
      )
    )
      throw Error(t("Bibliothèque de profils invalide."));
    setLibrary({ version: reply.version, revision: reply.revision, presets: reply.presets });
    return reply;
  }
  async function run(work: (current: () => boolean) => Promise<void>, changesPlayback = true) {
    if (busy() || blocked || !host.enabled()) return false;
    const held = ++epoch,
      owner = scope;
    const current = () => !disposed && held === epoch && owner === interfaceProfileIdentity();
    setBusy(true);
    setMutating(changesPlayback);
    setError("");
    try {
      await work(current);
      return current();
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      if (held === epoch) {
        setBusy(false);
        setMutating(false);
      }
    }
  }
  const refresh = () =>
    run(async (current) => {
      await request({ action: "list" }, current);
      if (selected()) {
        const saved = await request({ action: "profile", id: selected() }, current);
        const actual = JSON.parse(await host.read());
        if (current())
          setSavedRevision(
            JSON.stringify(saved.profile) === JSON.stringify(actual) ? host.revision() : -1,
          );
      }
    }, false);
  function fallbackName() {
    const base = t("Profil par défaut de Phémios");
    const used = new Set(library().presets.map((p) => p.name.toLowerCase()));
    if (!used.has(base.toLowerCase())) return base;
    for (let suffix = 2; suffix <= 512; suffix++) {
      const name = `${base} (${suffix})`;
      if (!used.has(name.toLowerCase())) return name;
    }
    throw Error(t("Nom de profil invalide."));
  }
  async function ensureFallback(current: () => boolean) {
    if (data().fallback) return;
    await request({ action: "list" }, current);
    const profile = JSON.parse(await host.read());
    if (!current()) return;
    const reply = await request(
      {
        action: "save",
        revision: library().revision,
        name: fallbackName(),
        profile,
      },
      current,
    );
    if (!reply.id) throw Error(t("Profil DSP absent."));
    commit({ ...data(), fallback: { id: reply.id, policy: host.policy() } });
  }
  async function apply(id: string, destination = host.device(), mode?: ListeningPolicy) {
    const context = host.context();
    return run(async (current) => {
      const preflight = () => current() && context === host.context();
      await ensureFallback(preflight);
      if (!preflight()) throw Error(t("La sortie audio a changé."));
      const reply = await request({ action: "profile", id }, preflight);
      if (reply.profile === undefined) throw Error(t("Profil DSP absent."));
      await host.apply(
        JSON.stringify(reply.profile),
        mode ?? data().policies?.find((p) => p.id === id)?.policy ?? host.policy(),
        destination,
        current,
      );
      if (!current()) return;
      rememberOutput(host.device());
      setSelected(id);
      setSavedRevision(host.revision());
      const remembered = data().bindings.find((b) => b.device === physicalOutput(destination));
      if (remembered)
        commit({
          ...data(),
          bindings: data().bindings.map((b) =>
            b.device === remembered.device ? { ...b, id, policy: host.policy() } : b,
          ),
        });
    });
  }
  async function remember(enabled: boolean) {
    return run(async (current) => {
      const device = currentDevice(),
        id = selected();
      if (enabled && modified())
        throw Error(
          t("Enregistrez les modifications du profil avant de l’associer à cette sortie."),
        );
      if (!device || !id) throw Error(t("Choisissez une sortie précise et un profil d’écoute."));
      if (enabled) await ensureFallback(current);
      const next = data();
      commit({
        ...next,
        bindings: [
          ...next.bindings.filter((b) => b.device !== device),
          ...(enabled ? [{ device, id, policy: host.policy() }] : []),
        ],
      });
    });
  }
  async function save(name: string, replace = false) {
    return run(async (current) => {
      const title = name.trim();
      if (!title || title.length > 120) throw Error(t("Nom de profil invalide."));
      await request({ action: "list" }, current);
      const profile = JSON.parse(await host.read());
      if (!current()) return;
      const old = library().presets.find((p) => p.id === selected());
      const reply = await request(
        replace && old && !old.readonly
          ? { action: "replace", revision: library().revision, id: old.id, profile }
          : { action: "save", revision: library().revision, name: title, profile },
        current,
      );
      if (!reply.id) throw Error(t("Profil DSP absent."));
      const savedId = reply.id;
      setSelected(savedId);
      setSavedRevision(host.revision());
      commit({
        ...data(),
        policies: [
          ...(data().policies ?? []).filter((p) => p.id !== savedId),
          { id: savedId, policy: host.policy() },
        ],
      });
      const oldBinding = binding();
      if (oldBinding)
        commit({
          ...data(),
          bindings: data().bindings.map((b) =>
            b === oldBinding ? { ...b, id: savedId, policy: host.policy() } : b,
          ),
        });
    });
  }
  function recall(device: string) {
    const b =
      data().bindings.find((b) => b.device === physicalOutput(device)) ??
      (data().bindings.length ? data().fallback : undefined);
    if (!b) {
      setSelected("");
      return undefined;
    }
    return apply(b.id, device, b.policy);
  }
  function rememberOutput(device: string) {
    if (blocked) return;
    commit({ ...data(), last: { device, policy: host.policy() } });
  }
  function modified() {
    return (
      !!selected() &&
      (savedRevision() !== host.revision() ||
        (data().policies?.find((p) => p.id === selected())?.policy ??
          binding()?.policy ??
          host.policy()) !== host.policy())
    );
  }
  reload();
  onCleanup(() => {
    disposed = true;
    epoch++;
  });
  return {
    reload,
    refresh,
    apply,
    recall,
    remember,
    save,
    rememberOutput,
    last: () => data().last,
    selected,
    entries: () => library().presets,
    busy,
    mutating,
    error,
    remembered: () => !!binding(),
    modified,
    name: () => library().presets.find((p) => p.id === selected())?.name ?? "",
    writable: () => !!library().presets.find((p) => p.id === selected() && !p.readonly),
  };
}
