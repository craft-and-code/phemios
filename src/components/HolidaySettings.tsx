import { createMemo, createResource, createSignal, onCleanup } from "solid-js";
import { locale, t } from "../i18n";
import { readCountryBorders } from "../geography/borders";
import {
  calendarHolidayCountry,
  holidayCountry,
  detectHolidayCountry,
  saveHolidayCountry,
} from "../library/public-holidays";
import { ChoiceSelect } from "./ChoiceSelect";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";

/** A device-local override also works when the user declines geolocation. */
export function HolidaySettings() {
  const [country, setCountry] = createSignal("");
  const [detected, setDetected] = createSignal("");
  const [error, setError] = createSignal("");
  const [pending, setPending] = createSignal(false);
  const [borders] = createResource(async () => {
    try {
      return await readCountryBorders();
    } catch {
      setError(t("Impossible de charger la liste des pays."));
      return [];
    }
  });
  try {
    setCountry(holidayCountry());
  } catch {
    setError(t("Le pays des jours fériés n’a pas pu être lu."));
  }
  const choices = createMemo(() => {
    const names = new Intl.DisplayNames([locale()], { type: "region" });
    const countries = new Set(
      (borders() ?? []).map((item) => item.code).filter((code) => /^[A-Z]{2}$/.test(code)),
    );
    if (country()) countries.add(country());
    const rows = [...countries].map((value) => ({ value, label: names.of(value) ?? value }));
    const automatic = country() ? "" : calendarHolidayCountry();
    return [
      {
        value: "",
        label: automatic
          ? t("Automatique · {0}", names.of(automatic) ?? automatic)
          : t("Automatique"),
      },
      ...rows.sort((a, b) => a.label.localeCompare(b.label, locale())),
    ];
  });
  function change(value: string) {
    setError("");
    try {
      saveHolidayCountry(value);
      setCountry(value);
      setDetected("");
    } catch {
      setError(t("Le pays des jours fériés n’a pas pu être enregistré."));
    }
  }
  let operation: AbortController | undefined;
  onCleanup(() => operation?.abort());
  async function locate() {
    if (pending() || country()) return;
    const request = (operation = new AbortController());
    setPending(true);
    setError("");
    setDetected("");
    try {
      const code = await detectHolidayCountry(request.signal);
      if (!request.signal.aborted)
        setDetected(new Intl.DisplayNames([locale()], { type: "region" }).of(code) ?? code);
    } catch {
      if (!request.signal.aborted) setError(t("Pays non détecté. Sélectionnez-le dans la liste."));
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }
  return (
    <section class="settings-card">
      <h2>{t("Jours fériés")}</h2>
      <label>
        {t("Pays du calendrier")}
        <ChoiceSelect
          label={t("Pays du calendrier")}
          value={country()}
          options={choices()}
          disabled={pending()}
          onChange={change}
        />
      </label>
      <div class="settings-actions">
        <ActionButton
          type="button"
          disabled={!!country() || pending()}
          busy={pending()}
          onClick={() => void locate()}
        >
          {t("Vérifier mon pays")}
        </ActionButton>
      </div>
      <p class="muted">
        {t(
          "Ce pays est utilisé dans le calendrier de l’Accueil et pour les nouveaux réveils. Vous pouvez le choisir sans autoriser la localisation.",
        )}
      </p>
      <Feedback
        message={detected() ? t("Pays détecté · {0}", detected()) : ""}
        onClose={() => setDetected("")}
      />
      <Feedback message={error()} error onClose={() => setError("")} />
    </section>
  );
}
