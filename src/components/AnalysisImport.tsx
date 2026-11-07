import { AnalysisImportView } from "./AnalysisImportView";
import { hasWebServices, importAnalysis } from "../platform/desktop";
/** File selection is the only native boundary; imports do not require an Aède account. */
export function AnalysisImport(props: {
  onImport: (files: unknown[], document: string) => void | Promise<void>;
  label?: string;
  onError: (message: string) => void;
}) {
  return <AnalysisImportView {...props} select={hasWebServices() ? importAnalysis : undefined} />;
}
