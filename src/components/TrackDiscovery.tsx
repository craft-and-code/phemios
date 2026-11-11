import { createMemo, createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { sourceCapabilities } from "../library/album-visibility";
import { createCatalogDetail } from "../library/catalog-detail";
import { useLibrary } from "../library/context";
import { queueAppendReason } from "../library/queue-append-policy";
import type { AccountSession } from "../library/server";
import { referenceSource } from "../library/sources";
import { confirmedDiscoveryTracks, readTrackDiscovery } from "../library/track-discovery";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import { TrackDiscoveryDialog } from "./TrackDiscoveryDialog";

export function TrackDiscovery(props: {
  reference: string;
  title: string;
  subtitle: string;
  release: string | null;
}) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const reference = props.reference;
    const owner = library.sessionFor(reference);
    return owner ? { reference, owner } : undefined;
  });
  const [opened, setOpened] = createSignal<ReturnType<typeof scope>>();
  const available = createCatalogDetail(
    () => props.reference,
    () => scope()?.owner,
    async (reference, owner) =>
      (await sourceCapabilities(referenceSource(reference), owner)).includes("track_discovery"),
  );
  return (
    <Show when={available.current()}>
      <ActionButton
        type="button"
        icon="compass"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.currentTarget.focus();
          setOpened(scope());
        }}
      >
        {t("Découvrir depuis ce titre")}
      </ActionButton>
      <Show when={scope() === opened() ? opened() : undefined} keyed>
        {(held) => (
          <DiscoverySession
            reference={held.reference}
            owner={held.owner}
            title={props.title}
            subtitle={props.subtitle}
            release={props.release}
            onClose={() => setOpened(undefined)}
          />
        )}
      </Show>
    </Show>
  );
}

function DiscoverySession(props: {
  reference: string;
  owner: AccountSession;
  title: string;
  subtitle: string;
  release: string | null;
  onClose: () => void;
}) {
  const library = useLibrary();
  const source = referenceSource(props.reference);
  const suggestions = createCatalogDetail(
    () => props.reference,
    () => props.owner,
    readTrackDiscovery,
  );
  let active = true;
  onCleanup(() => {
    active = false;
  });
  const appendReason = () =>
    queueAppendReason(props.reference, {
      role: props.owner.account.role,
      busy: library.player.busy() || library.player.appending(),
      device: library.player.device(),
      first: library.player.queue()[0]?.reference,
    }) || (!library.player.canStart(props.reference) ? t("Lecture indisponible.") : "");
  return (
    <TrackDiscoveryDialog
      title={props.title}
      subtitle={props.subtitle}
      release={props.release}
      rows={suggestions.current()}
      busy={suggestions.pending()}
      error={suggestions.error()}
      appendReason={appendReason()}
      artwork={(release) => (
        <span class="track-discovery-cover">
          <Show
            when={release ? library.image(release, "cover") : undefined}
            fallback={<Icon name="disc" />}
          >
            {(url) => <img src={url()} alt="" />}
          </Show>
        </span>
      )}
      onAppend={(references) =>
        library.player.appendSelection(async (current) => {
          if (!active || !current()) return;
          const confirmed = await readTrackDiscovery(props.reference, props.owner);
          if (!active || !current()) return;
          return { items: confirmedDiscoveryTracks(confirmed, references) };
        }, source)
      }
      onRetry={() => void suggestions.refetch()}
      onClose={props.onClose}
    />
  );
}
