import { RefreshButton } from "../components/RefreshButton";
import { StickyHeader } from "../components/StickyHeader";
import { AccountNotice } from "../components/AccountNotice";
import { Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createAchievementLoading } from "../library/achievement-loading";
import { AchievementGrid } from "../components/AchievementGrid";
import { Feedback } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
/** The engine exposes only anonymous locks until owner-private evidence unlocks them. */
export function AchievementsPage() {
  const library = useLibrary();
  const loaded = createAchievementLoading(library.session, library.source);
  const rows = loaded.current;
  return (
    <section class="page result-page achievements-page">
      <StickyHeader visible={!!library.session()}>
        <div class="section-heading">
          <p>{rows() ? t("{0} / {1} dévoilés", rows()!.unlocked, rows()!.total) : ""}</p>
          <RefreshButton
            identity={library.session()}
            busy={loaded.loading()}
            disabled={!library.session() || (loaded.pending() && !loaded.loading())}
            onCancel={loaded.cancel}
            onRefresh={loaded.refetch}
          />
        </div>
      </StickyHeader>
      <AccountNotice />
      <Feedback error message={loaded.error()} />
      <Show
        when={library.session()}
        fallback={
          <EmptyState icon="trophy">{t("Aucun trophée dévoilé dans cette sélection.")}</EmptyState>
        }
      >
        <AchievementGrid items={rows()?.items ?? []} />
      </Show>
    </section>
  );
}
