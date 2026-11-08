import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { Button, EqualizerEditor, PresetLibrary } from "../../packages/ui";
import { useLibrary } from "../library/context";
import { createCatalogDetail } from "../library/catalog-detail";
import { parseAnnotationResponse } from "../library/annotation-loading";
import { annotationScope } from "../library/annotation-scope";
import { annotationWriter } from "../library/annotation-writes";
import { albumDspHost } from "../library/album-dsp";
import { supportsAlbumDsp } from "../library/album-visibility";
import { referenceSource } from "../library/sources";
import { isNative, playbackProfile, playbackPresets, requestAede } from "../platform/desktop";
import { createEqualizerLabels } from "./equalizer-labels";
import { presetLabels } from "./preset-labels";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** Owner-scoped album binding. The canonical editor and preset library supply every DSP operation. */
export function AlbumDspSettings(props: { reference: string }) {
  const library = useLibrary();
  const owner = annotationScope(
    () => props.reference,
    () => library.sessionFor(props.reference),
  );
  const read = createCatalogDetail(
    () => props.reference,
    () => library.sessionFor(props.reference),
    async (reference, owner) =>
      parseAnnotationResponse(
        await requestAede(
          "/api/me/v1/annotation",
          { ref: reference },
          "GET",
          null,
          referenceSource(reference),
          owner,
        ),
        reference,
      ),
  );
  const document = createMemo(() => read.current()?.album_dsp ?? null);
  const revision = createMemo(() => read.current()?.album_dsp_revision ?? null);
  const context = createMemo(() => ({
    reference: owner().reference,
    owner: owner().session,
    document: document(),
    revision: revision(),
  }));
  const support = createCatalogDetail(
    () => props.reference,
    () => library.sessionFor(props.reference),
    supportsAlbumDsp,
  );
  const [open, setOpen] = createSignal(false),
    [confirm, setConfirm] = createSignal(false),
    [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  createEffect(() => {
    context();
    setConfirm(false);
    setError("");
    setPending(false);
  });
  const writer = createMemo(() => {
    const held = context();
    return annotationWriter({
      reference: held.reference,
      active: () =>
        !disposed &&
        context() === held &&
        !!held.owner &&
        library.sessionFor(held.reference) === held.owner,
      request: (patch) =>
        requestAede(
          "/api/me/v1/annotation",
          { ref: held.reference },
          "PUT",
          patch,
          referenceSource(held.reference),
          held.owner,
        ),
      publish: (saved) => library.updateAnnotation(held.reference, saved),
      pending: (count) => {
        if (!disposed && context() === held) setPending(count > 0);
      },
    });
  });
  const host = albumDspHost({
    context,
    current: (held) =>
      !disposed &&
      context() === held &&
      !!held.owner &&
      library.sessionFor(held.reference) === held.owner,
    native: (text, request) => playbackProfile(text, null, null, request),
    write: async (held, patch) => {
      if (context() !== held || disabled())
        throw Error(t("Modification du profil d’album indisponible."));
      await writer().write(patch);
      if (context() === held) await read.refetchAfterWrite();
    },
  });
  const disabled = () =>
    !isNative() ||
    !context().owner ||
    context().owner?.account.role === "auditor" ||
    read.current() === undefined ||
    read.pending() ||
    !!read.error();
  const commonLabel = createEqualizerLabels();
  const label = (key: string) =>
    ({
      Equalization: t("Égalisation de l’album"),
      "Apply to playback": t("Enregistrer pour cet album"),
      "Load current profile": t("Recharger le profil de l’album"),
      "Preamp (dB)": t("Préampli de l’album (dB)"),
      "Compatible filter changes use a short transition. Gain, protection and output changes apply when playback reopens.":
        t(
          "La correction s’ajoute au profil d’écoute en mode DSP, pour les prochains titres préparés. Les marges de protection restent prioritaires.",
        ),
    })[key] ?? commonLabel(key);
  async function clear() {
    if (!confirm()) {
      setConfirm(true);
      return;
    }
    const held = context();
    setError("");
    try {
      await host.clear();
    } catch (failure) {
      if (!disposed && context() === held) setError(String(failure));
    }
  }
  return (
    <>
      <Feedback error persistent message={support.error() || read.error()} />
      <Show when={support.current() === false}>
        <p>{t("Mettez à jour Aède pour enregistrer une correction d’album.")}</p>
      </Show>
      <Show when={support.current() === true}>
        <details
          class="settings-card album-dsp-settings"
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary>
            {t("Profil DSP de l’album")}{" "}
            <span class="badge">{document() ? t("Personnalisé") : t("Profil habituel")}</span>
          </summary>
          <p class="muted">
            {t(
              "Correction personnelle EQ et gain, propre à cette édition. Le profil du casque, le crossfeed et la protection restent dans le profil d’écoute.",
            )}
          </p>
          <Show when={!isNative()}>
            <p>{t("L’édition du DSP d’album nécessite l’application desktop.")}</p>
          </Show>
          <Show when={open() && isNative()}>
            <EqualizerEditor
              albumOnly
              initiallyOpen
              scope={context()}
              disabled={disabled()}
              read={host.read}
              inspect={(text, rate) => playbackProfile(text, null, rate)}
              operate={(text, request) => playbackProfile(text, null, null, request)}
              commit={host.save}
              label={label}
            />
            <p class="muted">
              {t(
                "L’association copie l’EQ paramétrique ou graphique et le préampli du préréglage. Les autres traitements ne sont pas copiés ; une modification ultérieure du préréglage ne remplace pas la correction de cet album.",
              )}
            </p>
            <PresetLibrary
              value={context()}
              disabled={disabled()}
              call={playbackPresets}
              read={host.read}
              commit={host.save}
              labels={{
                ...presetLabels(),
                title: t("Bibliothèque commune — EQ/gain pour cet album"),
                apply: t("Associer l’EQ/gain à cet album"),
                save: t("Copier le profil d’album enregistré dans la bibliothèque"),
              }}
            />
            <Show when={document()}>
              <div class="settings-actions">
                <Button
                  type="button"
                  disabled={disabled() || pending()}
                  onClick={() => void clear()}
                >
                  {confirm()
                    ? t("Confirmer le retour au profil habituel")
                    : t("Revenir au profil habituel")}
                </Button>
                <Show when={confirm()}>
                  <Button type="button" tone="ghost" onClick={() => setConfirm(false)}>
                    {t("Annuler")}
                  </Button>
                </Show>
              </div>
            </Show>
            <Feedback error persistent message={error()} />
          </Show>
        </details>
      </Show>
    </>
  );
}
