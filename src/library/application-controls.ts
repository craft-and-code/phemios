import { onCleanup } from "solid-js";
import type { ApplicationCommand } from "./application-command";
import type { AccountSession } from "./server";
import { engineReference, type SourceId } from "./sources";
export type ApplicationAdmission = {
  source: SourceId;
  owner: AccountSession;
  current: () => boolean;
};
type Handler = (
  command: ApplicationCommand,
  admission: ApplicationAdmission,
) => Promise<unknown> | unknown;
/** Registered controllers retain one mount lifetime. No raw IPC or arbitrary event is exposed. */
export function createApplicationControls() {
  const handlers = new Map<ApplicationCommand["type"], Handler>();
  return {
    register<K extends ApplicationCommand["type"]>(
      type: K,
      handler: (
        command: Extract<ApplicationCommand, { type: K }>,
        admission: ApplicationAdmission,
      ) => Promise<unknown> | unknown,
    ) {
      const held = handler as Handler;
      handlers.set(type, held);
      onCleanup(() => {
        if (handlers.get(type) === held) handlers.delete(type);
      });
    },
    capabilities: () => [...handlers.keys()],
    async execute(
      command: ApplicationCommand,
      admission: ApplicationAdmission,
    ): Promise<Record<string, unknown>> {
      if (!admission.current()) throw Error("Phémios account changed or is unavailable");
      if (command.type === "capabilities")
        return {
          commands: [...handlers.keys()],
          source: admission.source,
          account: admission.owner.account.id,
        };
      const handler = handlers.get(command.type);
      if (!handler)
        throw Error(`Phémios controller ${command.type} is not mounted; open its view first`);
      const result = await handler(command, admission);
      if (new TextEncoder().encode(JSON.stringify(result ?? null)).length > 12_288)
        throw Error("Phémios result exceeds the MCP limit; narrow the request");
      if (!admission.current()) throw Error("Phémios account changed during the command");
      if (result && typeof result === "object" && !Array.isArray(result))
        return result as Record<string, unknown>;
      return { accepted: true, type: command.type, result: result ?? null };
    },
  };
}
/** Only exact identities owned by the admitted source may enter an existing catalogue operation. */
export function applicationReference(reference: string, source: SourceId) {
  if (
    !/^(release|artist|track|video|collection|label|recording|work|release_group|genre):[^\s]/.test(
      reference,
    ) ||
    reference.length > 8192 ||
    /\p{Cc}/u.test(reference)
  )
    throw Error("Invalid catalogue reference");
  const raw = engineReference(reference, source),
    colon = raw.indexOf(":");
  return `${raw.slice(0, colon + 1)}@phemios/${source}/${raw.slice(colon + 1)}`;
}
/** Keep each page below the native acknowledgement limit while returning an exact continuation. */
export function applicationPage<T>(values: readonly T[], offset = 0, limit = 20) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    throw Error("Invalid result page");
  const items: T[] = [];
  let bytes = 0;
  for (const row of values.slice(offset, offset + limit)) {
    const size = new TextEncoder().encode(JSON.stringify(row)).length;
    if (bytes + size > 11000) break;
    items.push(row);
    bytes += size;
  }
  if (!items.length && offset < values.length)
    throw Error("One result exceeds the acknowledgement limit");
  const next = offset + items.length;
  return { items, total: values.length, offset, next_offset: next < values.length ? next : null };
}
