import { createMemo, on, type Accessor } from "solid-js";

/** A view opened after a status was published must not announce that earlier result again. */
export function createFreshStatus(status: Accessor<string>): Accessor<string> {
  return createMemo(
    on(status, (value) => value, { defer: true }),
    "",
  ) as Accessor<string>;
}
