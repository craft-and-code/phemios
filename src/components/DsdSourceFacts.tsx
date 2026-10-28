import { Show } from "solid-js";
import { t } from "../i18n";
import { dsdFacts, type DsdCapabilities } from "../library/dsd-capabilities";
/** Separate original one-bit source facts from listening/measurement PCM capabilities. */
export function DsdSourceFacts(props: {
  properties: { codec: string; dsd?: DsdCapabilities | null };
}) {
  const facts = () => dsdFacts(props.properties);
  return (
    <Show when={facts()}>
      {(row) => (
        <section aria-label={t("Format et capacités DSD")}>
          <h3>{row().label}</h3>
          <dl class="track-facts">
            <div>
              <dt>{t("Lecture en PCM")}</dt>
              <dd>{row().playback}</dd>
            </div>
            <Show when={row().measurement}>
              <div>
                <dt>{t("Analyse et spectrogramme")}</dt>
                <dd>{row().measurement}</dd>
              </div>
            </Show>
          </dl>
          <Show when={row().converted}>
            <p class="notice">
              {t(
                "Les modes Sans DSP et DSP convertissent le DSD en PCM. Le mode DSD via DoP conserve les bits DSD et exige une App, un moteur Aède et un DAC compatibles.",
              )}
            </p>
          </Show>
        </section>
      )}
    </Show>
  );
}
