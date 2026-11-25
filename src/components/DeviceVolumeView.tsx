import { Show, createUniqueId } from "solid-js";
import { t } from "../i18n";
import type { DeviceVolumeSnapshot } from "../library/device-volume";
import { Feedback } from "./Feedback";
export function DeviceVolumeView(props: {
  snapshot?: DeviceVolumeSnapshot | undefined;
  error: string;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const id = createUniqueId(),
    hint = createUniqueId();
  return (
    <fieldset class="device-volume">
      <legend>{t("Volume du périphérique")}</legend>
      <p id={hint} class="muted">
        {t("Partagé entre les applications. Ce réglage ne change pas le volume de Phémios.")}
      </p>
      <Feedback error persistent message={props.error} />
      <Show
        when={props.snapshot?.level}
        fallback={
          !props.error && (
            <p class="muted">
              {props.disabled
                ? t("Commande indisponible dans ce mode de lecture.")
                : props.snapshot
                  ? t("Cette sortie ne propose pas de volume pilotable.")
                  : t("Lecture du volume du périphérique…")}
            </p>
          )
        }
      >
        {(level) => (
          <>
            <label for={id}>
              <span>
                {t("Niveau du périphérique")}{" "}
                <output>
                  {Math.round(level().scalar * 100)} %
                  {level().decibels === null ? "" : ` · ${level().decibels!.toFixed(1)} dB`}
                </output>
              </span>
              <input
                id={id}
                type="range"
                min="0"
                max="100"
                step="1"
                value={level().scalar * 100}
                aria-describedby={hint}
                disabled={props.disabled}
                onInput={(e) => props.onChange(e.currentTarget.valueAsNumber / 100)}
              />
            </label>
          </>
        )}
      </Show>
    </fieldset>
  );
}
