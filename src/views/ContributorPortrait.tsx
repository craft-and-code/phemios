import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { ContributorPortraitView } from "../components/ContributorPortraitView";
import { t } from "../i18n";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useLibrary } from "../library/context";
import {
  parsePortraitAttribution,
  type ContributorPortrait as Portrait,
} from "../library/music-entity";
import { referenceSource } from "../library/sources";
import { artworkAede, requestAede } from "../platform/desktop";

function filename(input: string): string {
  const value = input.trim();
  if (!value.includes("://")) return value.replace(/^File:/i, "");
  try {
    const url = new URL(value);
    const path = decodeURIComponent(url.pathname);
    if (
      url.origin === "https://commons.wikimedia.org" &&
      !url.username &&
      !url.password &&
      path.startsWith("/wiki/File:")
    )
      return path.slice("/wiki/File:".length);
  } catch {
    // Invalid or incomplete file-page URL.
  }
  throw new Error(t("Indiquez le lien d’une image sur Wikimedia Commons."));
}

export function ContributorPortrait(props: {
  reference: string;
  name: string;
  portrait: Portrait;
  readOnly?: boolean;
}) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const source = referenceSource(props.reference);
    const owner = library.sessionFor(props.reference);
    const policy = library.parental.viewScope();
    const prefix = source === "local" ? "@phemios/local/" : "";
    const ref = `artist:${prefix}mbid:${props.portrait.mbid}`;
    return owner && library.parental.available(source) ? { source, owner, policy, ref } : false;
  });
  const canImport = () => {
    const held = scope();
    return (
      !props.readOnly && props.portrait.importable && held && held.owner.account.role === "admin"
    );
  };
  const [imported, setImported] = createSignal<{
    scope: Exclude<ReturnType<typeof scope>, false>;
    credit: ReturnType<typeof parsePortraitAttribution>;
  }>();
  const attribution = () => {
    const result = imported();
    return result && result.scope === scope() ? result.credit : props.portrait.attribution;
  };
  const read = createDiagnosticRead(
    () => (attribution() ? scope() : false),
    (held) => artworkAede(held.ref, "contributor-portrait", held.owner.nativeSession),
  );
  const [image, setImage] = createSignal<string>();
  createEffect(() => {
    const bytes = read.current();
    const url = bytes && URL.createObjectURL(new Blob([bytes]));
    setImage(url);
    if (url) onCleanup(() => URL.revokeObjectURL(url));
  });
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  async function importPortrait(value?: string) {
    const current = scope();
    if (!current || !canImport()) return;
    const result = await requestAede(
      "/api/admin/v1/contributor-portrait",
      {},
      "POST",
      { reference: current.ref, ...(value === undefined ? {} : { filename: filename(value) }) },
      current.source,
      current.owner,
    );
    if (result === null)
      throw Error(
        t(
          "Aucun portrait compatible n’est lié à cette personne. Vous pouvez choisir un fichier Wikimedia Commons.",
        ),
      );
    if (!disposed && scope() === current)
      setImported({ scope: current, credit: parsePortraitAttribution(result) });
  }
  return (
    <ContributorPortraitView
      name={props.name}
      attribution={scope() ? attribution() : null}
      image={image()}
      error={read.error()}
      loading={read.loading()}
      onDownload={canImport() && props.portrait.automatic ? () => importPortrait() : undefined}
      onImport={canImport() ? importPortrait : undefined}
    />
  );
}
