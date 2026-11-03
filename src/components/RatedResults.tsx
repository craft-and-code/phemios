import { PersonalResults, type PersonalResultsProps } from "./PersonalResults";
/** Stable rating presentation delegates grouping to the shared personal results. */
export function RatedResults(props: Omit<PersonalResultsProps, "mode">) {
  return <PersonalResults {...props} mode="ratings" />;
}
