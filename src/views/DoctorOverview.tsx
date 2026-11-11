import { DoctorOverviewView } from "../components/DoctorOverviewView";
import { AccountNotice } from "../components/AccountNotice";
import { Feedback } from "../components/Feedback";
import { useLibrary } from "../library/context";
import { readCreditAudit } from "../library/credit-audit";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { parseDiagnosis } from "../library/statistics";
import { requestAede } from "../platform/desktop";

/** The index requests only enough of each report to display its catalogue totals. */
export function DoctorOverview() {
  const library = useLibrary();
  const scope = () => {
    const owner = library.session(),
      source = library.source();
    return owner && library.parental.available(source)
      ? { owner, source, policy: library.parental.viewScope() }
      : false;
  };
  const health = createDiagnosticRead(scope, async ({ owner, source }) =>
    parseDiagnosis(await requestAede("/api/v1/doctor", { limit: "1" }, "GET", null, source, owner)),
  );
  const credits = createDiagnosticRead(scope, ({ owner, source }, admission) =>
    readCreditAudit(owner, source, admission.current, { limit: 1 }),
  );

  return (
    <DoctorOverviewView
      admin={library.session()?.account.role === "admin"}
      notice={<AccountNotice />}
      health={health.current()?.summary}
      credits={credits.current()}
      healthFeedback={<Feedback error persistent message={health.error()} />}
      creditsFeedback={<Feedback error persistent message={credits.error()} />}
    />
  );
}
