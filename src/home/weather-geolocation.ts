import { t } from "../i18n";
import { parseHomeWeatherLocation, type HomeWeatherLocation } from "./weather-location";
/** One-shot location for the unconfigured Home widget or its explicit button; no watcher or reverse-geocoding request. */
export function requestWeatherPosition(signal?: AbortSignal): Promise<HomeWeatherLocation> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  if (globalThis.isSecureContext === false)
    return Promise.reject(
      new Error(
        t(
          "La localisation nécessite un contexte sécurisé. Recherchez une ville ou utilisez une connexion HTTPS.",
        ),
      ),
    );
  if (typeof navigator === "undefined" || !navigator.geolocation)
    return Promise.reject(new Error(t("Géolocalisation indisponible. Recherchez une ville.")));
  return new Promise((resolve, reject) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: HomeWeatherLocation | Error) => {
      if (finished) return;
      finished = true;
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (value instanceof Error) reject(value);
      else resolve(value);
    };
    const abort = () => finish(new DOMException("Aborted", "AbortError"));
    signal?.addEventListener("abort", abort, { once: true });
    timer = setTimeout(
      () => finish(new Error(t("La localisation a expiré. Recherchez une ville."))),
      10000,
    );
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          try {
            finish(
              parseHomeWeatherLocation({
                name: t("Ma position"),
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
              }),
            );
          } catch (failure) {
            finish(
              failure instanceof Error ? failure : new Error(t("Localisation météo invalide.")),
            );
          }
        },
        (error) =>
          finish(
            new Error(
              error.code === 1
                ? t(
                    "Localisation bloquée par le système ou cette fenêtre. Vérifiez les réglages de localisation de Phémios ou de votre navigateur, puis réessayez. Sinon, recherchez une ville.",
                  )
                : error.code === 3
                  ? t("La localisation a expiré. Recherchez une ville.")
                  : t("Position indisponible. Recherchez une ville."),
            ),
          ),
        { enableHighAccuracy: false, maximumAge: 15 * 60 * 1000, timeout: 10000 },
      );
    } catch {
      finish(new Error(t("Position indisponible. Recherchez une ville.")));
    }
  });
}
