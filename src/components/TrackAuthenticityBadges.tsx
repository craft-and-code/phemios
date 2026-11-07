import { For } from "solid-js";
import { StatusBadge } from "../../packages/ui/StatusBadge";
import { retainedAuthenticity } from "../analysis-report/model";
import { t } from "../i18n";

/** Detection badges are separate from the declared file format and resolution. */
export function TrackAuthenticityBadges(props: { analyses: readonly unknown[] }) {
  const findings = () => {
    for (const analysis of props.analyses) {
      const badges = retainedAuthenticity(analysis);
      if (badges.length) return badges;
    }
    return [];
  };
  return (
    <For each={findings()}>
      {(badge) => (
        <StatusBadge tone={badge.tone} title={`${t("Analyse FlacCompagnon")} · ${t(badge.name)}`}>
          {t(badge.label)}
        </StatusBadge>
      )}
    </For>
  );
}
