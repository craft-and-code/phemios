import { parsePlaybackPresentation } from "../visualizer/layers";
import { errorMessage } from "./aede-availability";
import { parseWindowPlacement } from "./window-placement-model";
import { parseHomeSettings } from "../home/settings";
import { parseAudioPreferences } from "./audio-preferences";
import { parseShortcuts } from "../navigation/shortcuts-policy";
import { readPreferences, applyPreferences } from "./preferences";
import { readMenuPreferences } from "../navigation/menu-preferences";
import { readToolPreferences } from "./tool-preferences";
import { createEffect, createSignal, onCleanup, on } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import {
  accountNameKey,
  accountNameMaximumLength,
  accountSettingKeys,
  moodColorsKey,
} from "./account-preference-keys";
import { parseMoodColors } from "./mood-colors";
import { managedLocalAccount } from "./account-list";
import {
  accountPreferenceOwner,
  activateInterfaceProfile,
  interfacePreferences,
  replaceInterfaceProfile,
  interfaceProfileOwner,
  interfaceProfileIdentity,
} from "./account-preferences";
function parseAccountName(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > accountNameMaximumLength ||
    /[\p{Cc}\u2028\u2029]/u.test(value)
  )
    throw new Error(t("Saisissez un nom affiché de 80 caractères maximum, sur une seule ligne."));
  return value.trim();
}
/** Publish only explicitly supported non-secret settings after a successful local write. */
export function announceSetting(key: string, raw: string) {
  if (typeof window !== "undefined" && accountSettingKeys.some((value) => value === key))
    window.dispatchEvent(
      new CustomEvent("phemios-setting-save", {
        detail: { key, value: JSON.parse(raw), owner: interfaceProfileOwner() },
      }),
    );
}
/** Parse the account projection without admitting native roots, credentials or arbitrary storage keys. */
export function parseAccountSettings(raw: unknown): Record<string, unknown> {
  const values = (raw as { values?: unknown })?.values;
  if (!values || typeof values !== "object" || Array.isArray(values))
    throw new Error(t("Préférences de compte invalides."));
  const result: Record<string, unknown> = {};
  for (const key of accountSettingKeys)
    if (Object.hasOwn(values, key)) {
      const value = (values as Record<string, unknown>)[key];
      if (JSON.stringify(value).length > 8192)
        throw new Error(t("Préférences de compte invalides."));
      if (key === moodColorsKey) {
        result[key] = Object.fromEntries(parseMoodColors(value));
        continue;
      }
      const storage = { getItem: () => JSON.stringify(value), setItem: () => {} };
      if (key === "phemios.window.v1") parseWindowPlacement(value);
      if (key === "phemios.home.v1") parseHomeSettings(value);
      if (key === "phemios.appearance") readPreferences(storage);
      if (key === "phemios.navigation.v1") readMenuPreferences(storage);
      if (key === "phemios.tools.v1") readToolPreferences(storage);
      if (key === "phemios.audio.v1") parseAudioPreferences(JSON.stringify(value));
      if (key === "phemios.shortcuts.v1") parseShortcuts(JSON.stringify(value));
      if (
        ["phemios.duration", "phemios.spectrum", "phemios.keep-awake"].includes(key) &&
        typeof value !== "boolean"
      )
        throw new Error(t("Préférences de compte invalides."));
      if (key === "phemios.visualizer" && parsePlaybackPresentation(value) === undefined)
        throw new Error(t("Préférences de compte invalides."));
      if (key === "phemios.spectrum-style" && !["gradient", "terminal"].includes(String(value)))
        throw new Error(t("Préférences de compte invalides."));
      result[key] = key === accountNameKey ? parseAccountName(value) : value;
    }
  return result;
}
/** Load once per authenticated identity; serialized patches never cross a replaced account/source. */
export function createSavedSettings(
  session: () => AccountSession | undefined,
  source: () => SourceId,
) {
  const [ready, setReady] = createSignal(false);
  const [reloadRevision, setReloadRevision] = createSignal(0);
  const [error, setError] = createSignal("");
  // A new save can publish the same message before and after a view is reopened.
  const [status, setStatus] = createSignal("", { equals: false });
  const [nameRevision, setNameRevision] = createSignal(0);
  const refreshName = () => setNameRevision((revision) => revision + 1);
  let hydration: Promise<void> = Promise.resolve();
  let generation = 0,
    loaded = false,
    loading = false,
    edited = new Map<string, unknown>(),
    failed = new Map<string, string>(),
    queue: Promise<void> = Promise.resolve(),
    pendingAppearance: { value: unknown } | undefined;
  createEffect(
    on([session, source, reloadRevision], ([identity, origin]) => {
      // Settings listeners read playback/UI signals; only identity changes may rehydrate the profile.
      const epoch = ++generation;
      // Retired patches retain their own guards but must not delay this profile's first write.
      queue = Promise.resolve();
      pendingAppearance = undefined;
      loaded = false;
      setReady(false);
      loading = !!identity;
      edited = new Map();
      failed = new Map();
      setError("");
      setStatus("");
      const owner = accountPreferenceOwner(identity, origin);
      try {
        activateInterfaceProfile(owner, (values) => parseAccountSettings({ values }));
      } catch (failure) {
        setError(String(failure));
      }
      refreshName();
      applyPreferences(readPreferences(interfacePreferences));
      window.dispatchEvent(new Event("phemios-settings-loaded"));
      window.dispatchEvent(new Event("phemios-preferences"));
      if (!identity) return;
      const projection = interfaceProfileIdentity();
      hydration = (async () => {
        try {
          const info = await requestAede<{ capabilities?: string[] }>(
            "/api/v1/status",
            {},
            "GET",
            null,
            origin,
            identity,
          );
          if (!info.capabilities?.includes("account_preferences"))
            throw new Error(
              t("Mettez à jour puis redémarrez Aède pour synchroniser vos préférences."),
            );
          if (epoch !== generation || session() !== identity) return;
          const values = parseAccountSettings(
            await requestAede("/api/me/v1/preferences", {}, "GET", null, origin, identity),
          );
          if (epoch !== generation || session() !== identity) return;
          const next = { ...values, ...Object.fromEntries(edited) };
          if (!replaceInterfaceProfile(projection, next)) return;
          refreshName();
          applyPreferences(readPreferences(interfacePreferences));
          loaded = true;
          setReady(true);
          loading = false;
          window.dispatchEvent(new Event("phemios-settings-loaded"));
          window.dispatchEvent(new Event("phemios-preferences"));
          setStatus("");
          for (const [key, value] of edited) enqueue(key, value, identity, origin, epoch);
          edited.clear();
        } catch (failure) {
          if (epoch === generation) {
            loading = false;
            setStatus("");
            setError(String(failure));
          }
        }
      })();
    }),
  );
  function save(event: Event) {
    const identity = session(),
      origin = source(),
      epoch = generation;
    if (!identity) {
      setStatus(t("Préférences enregistrées sur cet appareil."));
      return;
    }
    const { key, value, owner } = (
      event as CustomEvent<{ key: string; value: unknown; owner?: string }>
    ).detail;
    if (owner !== accountPreferenceOwner(identity, origin)) return;
    if (!accountSettingKeys.some((known) => known === key)) return;
    if (loading) {
      edited.set(key, value);
      setStatus(t("Enregistrement…"));
      return;
    }
    if (!loaded) {
      setError(
        t("Préférences enregistrées sur cet appareil ; synchronisation du compte indisponible."),
      );
      return;
    }
    enqueue(key, value, identity, origin, epoch);
  }
  function enqueue(
    key: string,
    value: unknown,
    identity: AccountSession,
    origin: SourceId,
    epoch: number,
  ) {
    // A colour picker can emit many complete palettes while one save is in flight.
    // Keep its latest waiting palette without delaying or changing other settings.
    const appearance = key === "phemios.appearance" ? { value } : undefined;
    if (appearance && pendingAppearance) {
      pendingAppearance.value = value;
      return queue;
    }
    if (appearance) pendingAppearance = appearance;
    queue = queue.then(async () => {
      if (epoch !== generation || identity !== session()) return;
      if (appearance) pendingAppearance = undefined;
      const payload = appearance ? appearance.value : value;
      setStatus(t("Enregistrement…"));
      try {
        // This endpoint has no revision conflict: its fixed 409 text means refusal before writing.
        // The native bridge exposes only translated text, so keep both supported languages.
        for (let attempt = 0; ; attempt++) {
          if (epoch !== generation || identity !== session()) return;
          try {
            await requestAede(
              "/api/me/v1/preferences",
              {},
              "PATCH",
              { values: { [key]: payload } },
              origin,
              identity,
            );
            break;
          } catch (failure) {
            if (
              attempt >= 4 ||
              ![
                "Les données ont changé ou sont occupées. Réessayez.",
                "Data changed or is busy. Retry.",
              ].includes(errorMessage(failure))
            )
              throw failure;
            await new Promise<void>((resolve) => setTimeout(resolve, 150 * 2 ** attempt));
          }
        }
        if (epoch === generation) {
          failed.delete(key);
          setError([...new Set(failed.values())].join(" · "));
          setStatus(failed.size ? "" : t("Enregistré dans votre compte Aède."));
        }
      } catch (failure) {
        if (epoch === generation) {
          failed.set(key, String(failure));
          setStatus("");
          setError([...new Set(failed.values())].join(" · "));
        }
      }
    });
    return queue;
  }
  const localAccount = () => {
    const identity = session();
    return identity && source() === "local" ? identity : undefined;
  };
  function localAccountName(): string {
    nameRevision();
    const identity = localAccount();
    if (!identity || interfaceProfileOwner() !== accountPreferenceOwner(identity, "local"))
      return "";
    const raw = interfacePreferences.getItem(accountNameKey);
    return raw === null ? "" : (JSON.parse(raw) as string);
  }
  async function saveAccountName(identity: AccountSession, raw: string) {
    if (identity !== localAccount())
      throw Error(t("Synchronisation des préférences indisponible."));
    const epoch = generation;
    await hydration;
    if (!loaded || epoch !== generation || identity !== localAccount())
      throw Error(error() || t("Synchronisation des préférences indisponible."));
    const value = parseAccountName(raw);
    await enqueue(accountNameKey, value, identity, "local", epoch);
    if (epoch !== generation || identity !== localAccount())
      throw Error(t("Synchronisation des préférences indisponible."));
    const failure = failed.get(accountNameKey);
    if (failure) throw Error(failure);
    interfacePreferences.setItem(accountNameKey, JSON.stringify(value));
    refreshName();
  }
  window.addEventListener("phemios-setting-save", save);
  onCleanup(() => {
    generation++;
    window.removeEventListener("phemios-setting-save", save);
    try {
      activateInterfaceProfile(undefined, (values) => parseAccountSettings({ values }));
    } catch {
      /* Preserve an unreadable device profile. */
    }
    applyPreferences(readPreferences(interfacePreferences));
    window.dispatchEvent(new Event("phemios-settings-loaded"));
    window.dispatchEvent(new Event("phemios-preferences"));
  });
  return {
    error,
    status,
    ready,
    localAccount,
    localAccountName,
    accountName: () =>
      localAccountName() ||
      (localAccount() && managedLocalAccount(localAccount()!.account, "local")
        ? t("Compte local")
        : session()?.account.username),
    saveAccountName,
    whenHydrated: () => hydration,
    async reload() {
      setReloadRevision((value) => value + 1);
      await Promise.resolve();
      await hydration;
      if (error()) throw Error(error());
    },
    async flush() {
      await queue;
      if (session() && (!loaded || error()))
        throw Error(error() || t("Synchronisation des préférences indisponible."));
    },
  };
}
